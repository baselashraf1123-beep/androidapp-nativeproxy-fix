import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Image,
  FlatList,
  TextInput,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  Dimensions,
  ScrollView,
  Alert,
} from 'react-native';
import {
  Camera as LucideCamera,
  Image as LucideImage,
  History,
  Settings,
  LayoutGrid,
  X,
  ChevronRight,
  Download,
  ShieldCheck,
} from 'lucide-react-native';
import { Camera, useCameraDevice, useCameraPermission } from 'react-native-vision-camera';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import * as SQLite from 'expo-sqlite';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import CryptoJS from 'crypto-js';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const { width } = Dimensions.get('window');
const ENC_PASSPHRASE = 'smartlabel-local-v1';

let dbSingleton = null;
function getDb() {
  if (!dbSingleton) dbSingleton = SQLite.openDatabase('smartlabel.db');
  return dbSingleton;
}

function encField(value, enabled) {
  if (!enabled) return String(value ?? '');
  return CryptoJS.AES.encrypt(String(value ?? ''), ENC_PASSPHRASE).toString();
}

function decField(value, rowEncrypted) {
  if (!rowEncrypted) return String(value ?? '');
  try {
    const bytes = CryptoJS.AES.decrypt(String(value ?? ''), ENC_PASSPHRASE);
    const s = bytes.toString(CryptoJS.enc.Utf8);
    return s || String(value ?? '');
  } catch {
    return String(value ?? '');
  }
}

function fileUrl(path) {
  if (!path) return '';
  const p = String(path).replace(/^file:\/\//, '');
  return `file://${p}`;
}

/** استخراج تقديري لحقول الملصق من نص OCR */
function parseInventoryLabel(raw) {
  const text = String(raw || '')
    .replace(/[\u200f\u200e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) {
    return { itemNo: '—', colorNo: '—', quantity: '—' };
  }

  const lines = String(raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const nums = text.match(/\d+(?:[.,]\d+)?/g) || [];
  const tokens = text.split(/[\s\n|,;/]+/).filter(Boolean);

  let itemNo = '';
  for (const line of lines) {
    if (/[A-Za-z\u0600-\u06FF]/.test(line) && !/^\d+(?:[.,]\d+)?$/.test(line)) {
      const clean = line.replace(/^[#:.\s]+|[#:.\s]+$/g, '');
      if (clean.length >= 1) {
        itemNo = clean;
        break;
      }
    }
  }
  if (!itemNo) {
    const wordish = tokens.find((t) => /[A-Za-z\u0600-\u06FF]/.test(t) && !/^\d+(?:[.,]\d+)?$/.test(t));
    itemNo = wordish || tokens[0] || '—';
  }

  let colorNo = '—';
  let quantity = '—';
  if (nums.length >= 2) {
    quantity = nums[nums.length - 1].replace(',', '.');
    colorNo = nums[nums.length - 2];
  } else if (nums.length === 1) {
    quantity = nums[0].replace(',', '.');
  }

  return {
    itemNo: itemNo.slice(0, 64),
    colorNo: String(colorNo).slice(0, 32),
    quantity: String(quantity).slice(0, 32),
  };
}

async function ensureLocalFileUri(uri) {
  if (!uri) return '';
  if (uri.startsWith('file://')) return uri;
  const name = `ocr_${Date.now()}.jpg`;
  const dest = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.copyAsync({ from: uri, to: dest });
  return dest;
}

async function persistPhoto(fromUri) {
  const id = Date.now().toString();
  const name = `label_${id}.jpg`;
  const to = `${FileSystem.documentDirectory}${name}`;
  await FileSystem.copyAsync({ from: fromUri, to });
  return to;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [view, setView] = useState('main');
  const [history, setHistory] = useState([]);
  const [currentLabel, setCurrentLabel] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [encryption, setEncryption] = useState(true);
  const [dbReady, setDbReady] = useState(false);

  const loadHistory = useCallback(async () => {
    const db = getDb();
    let rows = [];
    try {
      await db.transactionAsync(async (tx) => {
        const r = await tx.executeSqlAsync(
          'SELECT id, item_no, color_no, quantity, date, image_uri, created_at, enc FROM labels ORDER BY created_at DESC',
          []
        );
        rows = r.rows || [];
      });
    } catch (e) {
      console.warn(e);
      return;
    }
    const mapped = rows.map((row) => {
      const enc = row.enc === 1;
      return {
        id: row.id,
        itemNo: decField(row.item_no, enc),
        colorNo: decField(row.color_no, enc),
        quantity: decField(row.quantity, enc),
        date: row.date,
        imageUrl: row.image_uri ? fileUrl(row.image_uri) : '',
      };
    });
    setHistory(mapped);
  }, []);

  useEffect(() => {
    (async () => {
      const db = getDb();
      try {
        await db.transactionAsync(async (tx) => {
          await tx.executeSqlAsync(
            `CREATE TABLE IF NOT EXISTS labels (
              id TEXT PRIMARY KEY NOT NULL,
              item_no TEXT NOT NULL,
              color_no TEXT NOT NULL,
              quantity TEXT NOT NULL,
              date TEXT NOT NULL,
              image_uri TEXT NOT NULL,
              created_at INTEGER NOT NULL,
              enc INTEGER NOT NULL DEFAULT 0
            );`,
            []
          );
        });
        setDbReady(true);
        await loadHistory();
      } catch (e) {
        console.warn(e);
        Alert.alert('قاعدة البيانات', 'تعذّر تهيئة التخزين المحلي.');
        setDbReady(true);
      }
    })();
  }, [loadHistory]);

  const runOcrOnUri = useCallback(async (sourceUri) => {
    const local = await ensureLocalFileUri(sourceUri);
    const result = await TextRecognition.recognize(local);
    const parsed = parseInventoryLabel(result?.text || '');
    const savedPath = await persistPhoto(local);
    return {
      id: Date.now().toString(),
      itemNo: parsed.itemNo,
      colorNo: parsed.colorNo,
      quantity: parsed.quantity,
      date: new Date().toLocaleDateString('ar-EG'),
      imageUrl: fileUrl(savedPath),
      rawPath: savedPath,
    };
  }, []);

  const handleOcrFromGallery = useCallback(
    async (pickerUri) => {
      setIsProcessing(true);
      try {
        const data = await runOcrOnUri(pickerUri);
        setCurrentLabel(data);
        setView('details');
      } catch (e) {
        console.warn(e);
        Alert.alert('مسح النص', 'تعذّر قراءة النص من الصورة. يمكنك إدخال البيانات يدوياً.');
        try {
          const local = await ensureLocalFileUri(pickerUri);
          const savedPath = await persistPhoto(local);
          setCurrentLabel({
            id: Date.now().toString(),
            itemNo: '',
            colorNo: '',
            quantity: '',
            date: new Date().toLocaleDateString('ar-EG'),
            imageUrl: fileUrl(savedPath),
            rawPath: savedPath,
          });
          setView('details');
        } catch (e2) {
          Alert.alert('خطأ', String(e2?.message || e2));
        }
      } finally {
        setIsProcessing(false);
      }
    },
    [runOcrOnUri]
  );

  const saveRecord = useCallback(
    async (data) => {
      const db = getDb();
      const id = data.id || Date.now().toString();
      const encFlag = encryption ? 1 : 0;
      const imgPath = (data.rawPath || data.imageUrl || '').replace(/^file:\/\//, '');
      try {
        await db.transactionAsync(async (tx) => {
          await tx.executeSqlAsync(
            `INSERT OR REPLACE INTO labels (id, item_no, color_no, quantity, date, image_uri, created_at, enc)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              encField(data.itemNo, encryption),
              encField(data.colorNo, encryption),
              encField(data.quantity, encryption),
              data.date,
              imgPath,
              Date.now(),
              encFlag,
            ]
          );
        });
        await loadHistory();
        setView('main');
        setActiveTab('history');
        setCurrentLabel(null);
      } catch (e) {
        Alert.alert('حفظ', String(e?.message || e));
      }
    },
    [encryption, loadHistory]
  );

  const exportCsv = useCallback(async () => {
    if (!history.length) {
      Alert.alert('تصدير', 'لا توجد سجلات للتصدير.');
      return;
    }
    const header = 'item_no,color_no,quantity,date\n';
    const lines = history.map(
      (h) =>
        `"${String(h.itemNo).replace(/"/g, '""')}","${String(h.colorNo).replace(/"/g, '""')}","${String(
          h.quantity
        ).replace(/"/g, '""')}","${String(h.date).replace(/"/g, '""')}"`
    );
    const bom = '\uFEFF';
    const csv = bom + header + lines.join('\n');
    const name = `smartlabel_export_${Date.now()}.csv`;
    const out = `${FileSystem.cacheDirectory}${name}`;
    await FileSystem.writeAsStringAsync(out, csv, { encoding: FileSystem.EncodingType.UTF8 });
    const can = await Sharing.isAvailableAsync();
    if (can) {
      await Sharing.shareAsync(out, { mimeType: 'text/csv', dialogTitle: 'تصدير السجل' });
    } else {
      Alert.alert('تصدير', `تم حفظ الملف:\n${out}`);
    }
  }, [history]);

  const filteredHistory = history.filter((h) =>
    String(h.itemNo).toLowerCase().includes(String(searchTerm).toLowerCase())
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#1D4ED8" />

      <View style={styles.statusBar}>
        <Text style={styles.statusTime}>
          {new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
        </Text>
        <View style={styles.statusIcons}>
          <LucideCamera size={12} color="#fff" />
          <View style={styles.batteryIcon} />
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {activeTab === 'home' && view === 'main' && (
          <HomeScreen
            onCamera={() => setView('camera')}
            onGallery={() => setView('gallery')}
            history={history.slice(0, 5)}
            dbReady={dbReady}
          />
        )}

        {view === 'camera' && (
          <CameraView
            onCancel={() => setView('main')}
            onCaptured={async (uri) => {
              setIsProcessing(true);
              try {
                const data = await runOcrOnUri(uri);
                setCurrentLabel(data);
                setView('details');
              } catch (e) {
                console.warn(e);
                Alert.alert('مسح النص', 'تعذّر قراءة النص. يمكنك تعديل الحقول يدوياً.');
                try {
                  const savedPath = await persistPhoto(uri);
                  setCurrentLabel({
                    id: Date.now().toString(),
                    itemNo: '',
                    colorNo: '',
                    quantity: '',
                    date: new Date().toLocaleDateString('ar-EG'),
                    imageUrl: fileUrl(savedPath),
                    rawPath: savedPath,
                  });
                  setView('details');
                } catch (e2) {
                  Alert.alert('خطأ', String(e2?.message || e2));
                }
              } finally {
                setIsProcessing(false);
              }
            }}
          />
        )}

        {view === 'gallery' && (
          <GalleryView
            onCancel={() => setView('main')}
            onPick={async () => {
              const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
              if (!perm.granted) {
                Alert.alert('إذن المعرض', 'يلزم السماح بالوصول للصور.');
                return;
              }
              const res = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                quality: 0.9,
              });
              if (!res.canceled && res.assets?.[0]?.uri) {
                await handleOcrFromGallery(res.assets[0].uri);
              }
            }}
          />
        )}

        {view === 'details' && currentLabel && (
          <DetailsScreen data={currentLabel} onSave={saveRecord} onCancel={() => setView('main')} />
        )}

        {activeTab === 'history' && (
          <HistoryScreen
            history={filteredHistory}
            search={searchTerm}
            onSearch={setSearchTerm}
            onExport={exportCsv}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen encryption={encryption} setEncryption={setEncryption} />
        )}
      </View>

      {view === 'main' && (
        <View style={styles.tabBar}>
          <TabButton icon={LayoutGrid} label="الرئيسية" active={activeTab === 'home'} onPress={() => setActiveTab('home')} />
          <TabButton icon={History} label="السجل" active={activeTab === 'history'} onPress={() => setActiveTab('history')} />
          <TabButton icon={Settings} label="الإعدادات" active={activeTab === 'settings'} onPress={() => setActiveTab('settings')} />
        </View>
      )}

      {isProcessing && <ProcessingOverlay />}
    </SafeAreaView>
    </GestureHandlerRootView>
  );
}

function HomeScreen({ onCamera, onGallery, history, dbReady }) {
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>الماسح الذكي</Text>
          <Text style={styles.subtitle}>نظام جرد الملصقات المتطور</Text>
          {!dbReady && <Text style={styles.hint}>جاري تحميل التخزين…</Text>}
        </View>
      </View>

      <View style={styles.mainActions}>
        <ActionButton icon={LucideCamera} label="الكاميرا" color="#2563EB" onPress={onCamera} />
        <ActionButton icon={LucideImage} label="المعرض" color="#10B981" onPress={onGallery} />
      </View>

      <View style={styles.recentContainer}>
        <View style={styles.recentHeader}>
          <Text style={styles.recentTitle}>آخر العمليات</Text>
        </View>
        <ScrollView showsVerticalScrollIndicator={false}>
          {history.length > 0 ? (
            history.map((item) => (
              <View key={item.id} style={styles.historyItem}>
                <View style={styles.itemIcon}>
                  <Text style={styles.itemLetter}>{(item.itemNo || '?')[0]}</Text>
                </View>
                <View style={styles.itemInfo}>
                  <Text style={styles.itemNo}>{item.itemNo}</Text>
                  <Text style={styles.itemDate}>{item.date}</Text>
                </View>
                <View style={styles.itemQty}>
                  <Text style={styles.qtyText}>{item.quantity}</Text>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>لا توجد بيانات محفوظة</Text>
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

function ActionButton({ icon: Icon, label, color, onPress }) {
  return (
    <TouchableOpacity style={[styles.actionBtn, { borderColor: color + '33' }]} onPress={onPress}>
      <View style={[styles.actionIconBg, { backgroundColor: color }]}>
        <Icon color="#fff" size={32} />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

function TabButton({ icon: Icon, label, active, onPress }) {
  return (
    <TouchableOpacity style={styles.tabItem} onPress={onPress}>
      <View style={[styles.tabIconContainer, active && styles.tabActiveBg]}>
        <Icon size={24} color={active ? '#2563EB' : '#94A3B8'} />
      </View>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ProcessingOverlay() {
  return (
    <View style={styles.overlay}>
      <ActivityIndicator size="large" color="#2563EB" />
      <Text style={styles.overlayText}>جاري استخراج البيانات...</Text>
    </View>
  );
}

function CameraView({ onCancel, onCaptured }) {
  const camera = useRef(null);
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  const takePicture = async () => {
    if (!camera.current) return;
    try {
      const photo = await camera.current.takePhoto({ flash: 'off', enableShutterSound: true });
      const uri = fileUrl(photo.path);
      await onCaptured(uri);
    } catch (e) {
      Alert.alert('الكاميرا', String(e?.message || e));
    }
  };

  if (!hasPermission) {
    return (
      <View style={[styles.screenWhite, styles.centered]}>
        <Text style={styles.subTitle}>يلزم إذن الكاميرا</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={requestPermission}>
          <Text style={styles.primaryBtnText}>منح الإذن</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onCancel} style={{ marginTop: 16 }}>
          <Text style={styles.linkText}>إلغاء</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={[styles.fullScreenBlack, styles.centered]}>
        <ActivityIndicator color="#fff" />
        <TouchableOpacity onPress={onCancel} style={{ marginTop: 24 }}>
          <Text style={{ color: '#fff' }}>إلغاء</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.fullScreenBlack}>
      <Camera ref={camera} style={StyleSheet.absoluteFill} device={device} isActive photo />
      <View style={styles.scannerOverlay} pointerEvents="none">
        <View style={styles.scanLine} />
      </View>
      <View style={styles.cameraControls}>
        <TouchableOpacity onPress={onCancel}>
          <X color="#fff" size={32} />
        </TouchableOpacity>
        <TouchableOpacity onPress={takePicture} style={styles.captureBtn} />
        <View style={{ width: 32 }} />
      </View>
    </View>
  );
}

function GalleryView({ onCancel, onPick }) {
  return (
    <View style={styles.screenWhite}>
      <View style={styles.subHeader}>
        <TouchableOpacity onPress={onCancel}>
          <ChevronRight size={32} color="#334155" />
        </TouchableOpacity>
        <Text style={styles.subTitle}>المعرض</Text>
        <View style={{ width: 32 }} />
      </View>
      <View style={[styles.screen, styles.centered, { flex: 1 }]}>
        <LucideImage size={64} color="#2563EB" />
        <Text style={[styles.subtitle, { textAlign: 'center', marginTop: 16 }]}>اختر صورة ملصق من جهازك</Text>
        <TouchableOpacity style={[styles.primaryBtn, { marginTop: 24 }]} onPress={onPick}>
          <Text style={styles.primaryBtnText}>فتح المعرض</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function DetailsScreen({ data, onSave, onCancel }) {
  const [form, setForm] = useState(data);
  useEffect(() => {
    setForm(data);
  }, [data]);

  return (
    <View style={styles.screenWhite}>
      <View style={styles.subHeader}>
        <TouchableOpacity onPress={onCancel}>
          <ChevronRight size={32} color="#334155" />
        </TouchableOpacity>
        <Text style={styles.subTitle}>مراجعة البيانات</Text>
        <TouchableOpacity onPress={() => onSave({ ...form, id: data.id, rawPath: data.rawPath })}>
          <Text style={styles.saveAction}>حفظ</Text>
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {form.imageUrl ? (
          <Image source={{ uri: form.imageUrl }} style={styles.detailsImg} />
        ) : null}
        <View style={styles.formContainer}>
          <Text style={styles.label}>رقم الصنف</Text>
          <TextInput style={styles.input} value={form.itemNo} onChangeText={(t) => setForm({ ...form, itemNo: t })} />
          <View style={styles.rowGap}>
            <View style={styles.flex1}>
              <Text style={styles.label}>اللون</Text>
              <TextInput style={styles.input} value={form.colorNo} onChangeText={(t) => setForm({ ...form, colorNo: t })} />
            </View>
            <View style={styles.flex1}>
              <Text style={styles.label}>الكمية</Text>
              <TextInput
                style={styles.input}
                value={form.quantity}
                keyboardType="decimal-pad"
                onChangeText={(t) => setForm({ ...form, quantity: t })}
              />
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function HistoryScreen({ history, search, onSearch, onExport }) {
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>السجل</Text>
        <TouchableOpacity style={styles.exportBtn} onPress={onExport}>
          <Download size={16} color="#fff" />
          <Text style={styles.exportText}>تصدير CSV</Text>
        </TouchableOpacity>
      </View>
      <TextInput
        style={styles.searchBar}
        placeholder="بحث برقم الصنف..."
        placeholderTextColor="#94A3B8"
        value={search}
        onChangeText={onSearch}
      />
      <FlatList
        data={history}
        keyExtractor={(item) => item.id}
        contentContainerStyle={history.length === 0 ? styles.listEmpty : { paddingHorizontal: 20, paddingBottom: 24 }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>لا توجد نتائج</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.historyItemLarge}>
            <View style={styles.itemIconLarge}>
              <Text style={styles.itemLetterLarge}>{(item.itemNo || '?')[0]}</Text>
            </View>
            <View style={styles.itemInfo}>
              <Text style={styles.itemNoLarge}>{item.itemNo}</Text>
              <Text style={styles.itemDate}>
                لون: {item.colorNo} • {item.date}
              </Text>
            </View>
            <View style={styles.qtyBadge}>
              <Text style={styles.qtyTextBadge}>{item.quantity}</Text>
            </View>
          </View>
        )}
      />
    </View>
  );
}

function SettingsScreen({ encryption, setEncryption }) {
  const v = Constants.expoConfig?.version ?? '1.0.0';
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>الإعدادات</Text>
      <View style={styles.settingCard}>
        <View style={styles.settingItem}>
          <View style={styles.settingRow}>
            <ShieldCheck color="#2563EB" />
            <View>
              <Text style={styles.settingLabel}>التشفير المحلي</Text>
              <Text style={styles.settingDesc}>تأمين الحقول عند الحفظ في قاعدة البيانات</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => setEncryption(!encryption)}
            style={[styles.toggle, encryption && styles.toggleActive]}
            accessibilityRole="switch"
            accessibilityState={{ checked: encryption }}
          >
            <View style={[styles.toggleCircle, encryption && styles.toggleCircleActive]} />
          </TouchableOpacity>
        </View>
      </View>
      <Text style={styles.versionText}>الإصدار {v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  statusBar: {
    height: 30,
    backgroundColor: '#1D4ED8',
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
  },
  statusTime: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  statusIcons: { flexDirection: 'row', alignItems: 'center', columnGap: 10 },
  batteryIcon: { width: 15, height: 8, borderWidth: 1, borderColor: '#fff', borderRadius: 1 },
  screen: { flex: 1, padding: 20 },
  screenWhite: { flex: 1, backgroundColor: '#fff' },
  centered: { justifyContent: 'center', alignItems: 'center' },
  hint: { fontSize: 12, color: '#64748B', marginTop: 6, textAlign: 'right' },
  header: { marginBottom: 30, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '900', color: '#1E293B', textAlign: 'right' },
  subtitle: { fontSize: 14, color: '#64748B', textAlign: 'right', marginTop: 5, fontWeight: 'bold' },
  mainActions: { flexDirection: 'row-reverse', columnGap: 20, marginBottom: 40 },
  actionBtn: {
    flex: 1,
    aspectRatio: 1,
    backgroundColor: '#fff',
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    elevation: 10,
    shadowColor: '#2563EB',
    shadowOpacity: 0.1,
    shadowRadius: 20,
  },
  actionIconBg: { width: 64, height: 64, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  actionLabel: { fontSize: 16, fontWeight: '900', color: '#334155' },
  recentContainer: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 40,
    padding: 25,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 30,
  },
  recentHeader: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  recentTitle: { fontSize: 18, fontWeight: '900', color: '#1E293B' },
  historyItem: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  itemIcon: { width: 40, height: 40, backgroundColor: '#EFF6FF', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemLetter: { color: '#2563EB', fontWeight: 'bold' },
  itemInfo: { flex: 1, paddingRight: 15 },
  itemNo: { fontSize: 14, fontWeight: 'bold', color: '#334155', textAlign: 'right' },
  itemDate: { fontSize: 10, color: '#94A3B8', textAlign: 'right' },
  itemQty: { backgroundColor: '#2563EB', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  qtyText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  tabBar: {
    height: 80,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexDirection: 'row-reverse',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingBottom: 10,
  },
  tabItem: { alignItems: 'center' },
  tabIconContainer: { padding: 8, borderRadius: 16 },
  tabActiveBg: { backgroundColor: '#EFF6FF' },
  tabLabel: { fontSize: 10, fontWeight: '900', color: '#94A3B8', marginTop: 4 },
  tabLabelActive: { color: '#2563EB' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.92)',
    zIndex: 1000,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayText: { marginTop: 15, fontSize: 18, fontWeight: '900', color: '#1E293B' },
  fullScreenBlack: { flex: 1, backgroundColor: '#000' },
  scannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    borderLeftWidth: 40,
    borderRightWidth: 40,
    borderTopWidth: 100,
    borderBottomWidth: 150,
    borderColor: 'rgba(0,0,0,0.5)',
  },
  scanLine: { width: '80%', height: 2, backgroundColor: '#2563EB', position: 'absolute', top: '42%' },
  cameraControls: { height: 120, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  captureBtn: { width: 70, height: 70, borderRadius: 35, borderWidth: 5, borderColor: '#fff', backgroundColor: 'rgba(255,255,255,0.2)' },
  subHeader: {
    height: 70,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
  },
  subTitle: { fontSize: 20, fontWeight: '900', color: '#1E293B' },
  detailsImg: { width: width - 40, height: ((width - 40) * 3) / 4, borderRadius: 30, marginHorizontal: 20, marginTop: 16, alignSelf: 'center' },
  formContainer: { padding: 20 },
  rowGap: { flexDirection: 'row', columnGap: 15, marginTop: 15 },
  flex1: { flex: 1 },
  label: { fontSize: 12, fontWeight: '900', color: '#94A3B8', marginBottom: 8, textAlign: 'right' },
  input: {
    height: 56,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    paddingHorizontal: 16,
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1E293B',
    textAlign: 'right',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  saveAction: { color: '#2563EB', fontSize: 18, fontWeight: '900' },
  exportBtn: {
    backgroundColor: '#10B981',
    flexDirection: 'row-reverse',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 15,
    columnGap: 10,
    alignItems: 'center',
  },
  exportText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  searchBar: {
    height: 55,
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingHorizontal: 20,
    marginBottom: 20,
    marginHorizontal: 20,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 5,
    textAlign: 'right',
    fontWeight: 'bold',
    color: '#1E293B',
  },
  historyItemLarge: {
    backgroundColor: '#fff',
    borderRadius: 30,
    padding: 20,
    marginBottom: 15,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 20,
    elevation: 5,
  },
  itemIconLarge: {
    width: 55,
    height: 55,
    backgroundColor: '#EFF6FF',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemLetterLarge: { fontSize: 24, fontWeight: 'bold', color: '#2563EB' },
  itemNoLarge: { fontSize: 18, fontWeight: '900', color: '#1E293B', textAlign: 'right' },
  qtyBadge: { backgroundColor: '#1E293B', paddingHorizontal: 15, paddingVertical: 6, borderRadius: 15 },
  qtyTextBadge: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  settingCard: { backgroundColor: '#fff', borderRadius: 30, padding: 10, marginTop: 8 },
  settingItem: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', padding: 15 },
  settingRow: { flexDirection: 'row-reverse', alignItems: 'center', columnGap: 15 },
  settingLabel: { fontSize: 16, fontWeight: '900', color: '#1E293B', textAlign: 'right' },
  settingDesc: { fontSize: 12, color: '#94A3B8', textAlign: 'right' },
  toggle: { width: 50, height: 28, borderRadius: 14, backgroundColor: '#E2E8F0', padding: 2, justifyContent: 'center' },
  toggleActive: { backgroundColor: '#2563EB' },
  toggleCircle: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', alignSelf: 'flex-end' },
  toggleCircleActive: { alignSelf: 'flex-start' },
  emptyState: { padding: 40, alignItems: 'center' },
  emptyText: { color: '#94A3B8', fontWeight: 'bold' },
  listEmpty: { flexGrow: 1, justifyContent: 'center' },
  primaryBtn: { backgroundColor: '#2563EB', paddingHorizontal: 28, paddingVertical: 14, borderRadius: 16 },
  primaryBtnText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  linkText: { color: '#2563EB', fontWeight: 'bold' },
  versionText: { marginTop: 24, textAlign: 'center', color: '#94A3B8', fontSize: 12 },
});
