import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  StyleSheet, View, Text, TouchableOpacity, Image, 
  FlatList, TextInput, Alert, Modal, ActivityIndicator,
  SafeAreaView, StatusBar, Platform, Dimensions, ScrollView
} from 'react-native';
import { 
  Camera as LucideCamera, Image as LucideImage, History, Settings, 
  Save, Undo, Redo, Plus, Search, Filter, Download, Share2, 
  Trash2, Edit2, Check, X, ChevronLeft, ChevronRight, Mic, Palette,
  LayoutGrid, ShieldCheck, Award, AlertCircle, FileText, ScanFace
} from 'lucide-react-native';

// --- Simulation Logic ---
const SAMPLES = {
  "1": { item: "Alba", color: "21", qty: "52.7" },
  "2": { item: "LAZURDE", color: "6", qty: "47.2" },
  "11": { item: "V.M", color: "35", qty: "49.5" },
  "14": { item: "0N001127", color: "801", qty: "35" },
  "16": { item: "SODIC", color: "19", qty: "54" }
};

const Security = {
  encrypt: (text, enabled) => enabled ? btoa(text).split('').reverse().join('') : text,
  decrypt: (text, enabled) => enabled ? atob(text.split('').reverse().join('')) : text
};

const { width, height } = Dimensions.get('window');

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [view, setView] = useState('main');
  const [history, setHistory] = useState([]);
  const [currentLabel, setCurrentLabel] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [encryption, setEncryption] = useState(true);

  const handleOCR = (id) => {
    setIsProcessing(true);
    setTimeout(() => {
      const data = SAMPLES[id] || SAMPLES["1"];
      setCurrentLabel({
        id: Date.now().toString(),
        itemNo: data.item,
        colorNo: data.color,
        quantity: data.qty,
        date: new Date().toLocaleDateString('ar-EG'),
        imageUrl: `https://picsum.photos/seed/${id}/800/600`
      });
      setIsProcessing(false);
      setView('details');
    }, 2000);
  };

  const saveRecord = (data) => {
    setHistory(prev => [data, ...prev]);
    setView('main');
    setActiveTab('history');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#1D4ED8" />
      
      {/* Simulation Header / Status Bar */}
      <View style={styles.statusBar}>
        <Text style={styles.statusTime}>12:45 م</Text>
        <View style={styles.statusIcons}>
          <LucideCamera size={12} color="#fff" />
          <View style={styles.batteryIcon} />
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {activeTab === 'home' && view === 'main' && (
          <HomeScreen onCamera={() => setView('camera')} onGallery={() => setView('gallery')} history={history.slice(0, 5)} />
        )}

        {view === 'camera' && (
          <CameraView onCancel={() => setView('main')} onCapture={() => handleOCR("1")} />
        )}

        {view === 'gallery' && (
          <GalleryView onCancel={() => setView('main')} onSelect={handleOCR} />
        )}

        {view === 'details' && currentLabel && (
          <DetailsScreen data={currentLabel} onSave={saveRecord} onCancel={() => setView('main')} />
        )}

        {activeTab === 'history' && (
          <HistoryScreen history={history} onSearch={setSearchTerm} search={searchTerm} />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen encryption={encryption} setEncryption={setEncryption} />
        )}
      </div>

      {/* Tabs */}
      {view === 'main' && (
        <View style={styles.tabBar}>
          <TabButton icon={LayoutGrid} label="الرئيسية" active={activeTab === 'home'} onPress={() => setActiveTab('home')} />
          <TabButton icon={History} label="السجل" active={activeTab === 'history'} onPress={() => setActiveTab('history')} />
          <TabButton icon={Settings} label="الإعدادات" active={activeTab === 'settings'} onPress={() => setActiveTab('settings')} />
        </View>
      )}

      {isProcessing && <ProcessingOverlay />}
    </SafeAreaView>
  );
}

// --- Components ---

function HomeScreen({ onCamera, onGallery, history }) {
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>الماسح الذكي</Text>
        <Text style={styles.subtitle}>نظام جرد الملصقات المتطور</Text>
      </View>

      <View style={styles.mainActions}>
        <ActionButton icon={LucideCamera} label="الكاميرا" color="#2563EB" onPress={onCamera} />
        <ActionButton icon={LucideImage} label="المعرض" color="#10B981" onPress={onGallery} />
      </View>

      <View style={styles.recentContainer}>
        <View style={styles.recentHeader}>
          <Text style={styles.recentTitle}>آخر العمليات</Text>
          <TouchableOpacity><Text style={styles.seeAll}>الكل</Text></TouchableOpacity>
        </View>
        <ScrollView showsVerticalScrollIndicator={false}>
          {history.length > 0 ? history.map(item => (
            <View key={item.id} style={styles.historyItem}>
              <View style={styles.itemIcon}><Text style={styles.itemLetter}>{item.itemNo[0]}</Text></View>
              <View style={styles.itemInfo}>
                <Text style={styles.itemNo}>{item.itemNo}</Text>
                <Text style={styles.itemDate}>{item.date}</Text>
              </View>
              <View style={styles.itemQty}><Text style={styles.qtyText}>{item.quantity}</Text></View>
            </View>
          )) : (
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
    <TouchableOpacity style={[styles.actionBtn, { borderColor: color + '20' }]} onPress={onPress}>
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

function CameraView({ onCancel, onCapture }) {
  return (
    <View style={styles.fullScreenBlack}>
      <View style={styles.scannerOverlay}>
        <View style={styles.scanLine} />
      </View>
      <View style={styles.cameraControls}>
        <TouchableOpacity onPress={onCancel}><X color="#fff" size={32} /></TouchableOpacity>
        <TouchableOpacity onPress={onCapture} style={styles.captureBtn} />
        <TouchableOpacity><LucideImage color="#fff" size={32} /></TouchableOpacity>
      </View>
    </View>
  );
}

function GalleryView({ onCancel, onSelect }) {
  return (
    <View style={styles.screenWhite}>
      <View style={styles.subHeader}>
        <TouchableOpacity onPress={onCancel}><ChevronRight size={32} color="#334155" /></TouchableOpacity>
        <Text style={styles.subTitle}>اختر صورة</Text>
      </View>
      <FlatList 
        data={Object.keys(SAMPLES)}
        numColumns={3}
        contentContainerStyle={{ padding: 10 }}
        keyExtractor={item => item}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => onSelect(item)} style={styles.galleryItem}>
            <Image source={{ uri: `https://picsum.photos/seed/${item}/200` }} style={styles.galleryImg} />
            <View style={styles.galleryBadge}><Text style={styles.galleryText}>#{item}</Text></View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

function DetailsScreen({ data, onSave, onCancel }) {
  const [form, setForm] = useState(data);
  return (
    <View style={styles.screenWhite}>
      <View style={styles.subHeader}>
        <TouchableOpacity onPress={onCancel}><ChevronRight size={32} color="#334155" /></TouchableOpacity>
        <Text style={styles.subTitle}>مراجعة البيانات</Text>
        <TouchableOpacity onPress={() => onSave(form)}><Text style={styles.saveAction}>حفظ</Text></TouchableOpacity>
      </View>
      <ScrollView p={20}>
        <Image source={{ uri: form.imageUrl }} style={styles.detailsImg} />
        <View style={styles.formContainer}>
          <Text style={styles.label}>رقم الصنف</Text>
          <TextInput style={styles.input} value={form.itemNo} onChangeText={t => setForm({...form, itemNo: t})} />
          <View style={{ flexDirection: 'row', gap: 15, marginTop: 15 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>اللون</Text>
              <TextInput style={styles.input} value={form.colorNo} onChangeText={t => setForm({...form, colorNo: t})} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>الكمية</Text>
              <TextInput style={styles.input} value={form.quantity} keyboardType="decimal-pad" onChangeText={t => setForm({...form, quantity: t})} />
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function HistoryScreen({ history, search, onSearch }) {
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>السجل</Text>
        <TouchableOpacity style={styles.exportBtn}><Download size={16} color="#fff" /><Text style={styles.exportText}>تصدير Excel</Text></TouchableOpacity>
      </View>
      <TextInput style={styles.searchBar} placeholder="بحث برقم الصنف..." value={search} onChangeText={onSearch} />
      <FlatList 
        data={history.filter(h => h.itemNo.includes(search))}
        keyExtractor={item => item.id}
        contentContainerStyle={{ padding: 20 }}
        renderItem={({ item }) => (
          <View style={styles.historyItemLarge}>
             <View style={styles.itemIconLarge}><Text style={styles.itemLetterLarge}>{item.itemNo[0]}</Text></View>
             <View style={styles.itemInfo}>
                <Text style={styles.itemNoLarge}>{item.itemNo}</Text>
                <Text style={styles.itemDate}>لون: {item.colorNo} • {item.date}</Text>
             </View>
             <View style={styles.qtyBadge}><Text style={styles.qtyTextBadge}>{item.quantity}</Text></View>
          </View>
        )}
      />
    </View>
  );
}

function SettingsScreen({ encryption, setEncryption }) {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>الإعدادات</Text>
      <View style={styles.settingCard}>
        <View style={styles.settingItem}>
           <View style={{ flexDirection: 'row', alignItems: 'center', gap: 15 }}>
              <ShieldCheck color="#2563EB" />
              <View>
                <Text style={styles.settingLabel}>التشفير المحلي</Text>
                <Text style={styles.settingDesc}>تأمين البيانات المخزنة</Text>
              </View>
           </View>
           <TouchableOpacity onPress={() => setEncryption(!encryption)} style={[styles.toggle, encryption && styles.toggleActive]}>
              <View style={[styles.toggleCircle, encryption && styles.toggleCircleActive]} />
           </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', direction: 'rtl' },
  statusBar: { height: 30, backgroundColor: '#1D4ED8', flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', px: 15 },
  statusTime: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  statusIcons: { flexDirection: 'row', gap: 10 },
  batteryIcon: { width: 15, height: 8, borderWidth: 1, borderColor: '#fff', borderRadius: 1 },
  screen: { flex: 1, padding: 20 },
  screenWhite: { flex: 1, backgroundColor: '#fff' },
  header: { marginBottom: 30, flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '900', color: '#1E293B', textAlign: 'right' },
  subtitle: { fontSize: 14, color: '#64748B', textAlign: 'right', marginTop: 5, fontWeight: 'bold' },
  mainActions: { flexDirection: 'row-reverse', gap: 20, marginBottom: 40 },
  actionBtn: { flex: 1, aspectRatio: 1, backgroundColor: '#fff', borderRadius: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, elevation: 10, shadowColor: '#2563EB', shadowOpacity: 0.1, shadowRadius: 20 },
  actionIconBg: { width: 64, height: 64, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  actionLabel: { fontSize: 16, fontWeight: '900', color: '#334155' },
  recentContainer: { flex: 1, backgroundColor: '#fff', borderRadius: 40, padding: 25, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 30 },
  recentHeader: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  recentTitle: { fontSize: 18, fontWeight: '900', color: '#1E293B' },
  seeAll: { color: '#2563EB', fontWeight: 'bold', fontSize: 12 },
  historyItem: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  itemIcon: { width: 40, height: 40, backgroundColor: '#EFF6FF', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemLetter: { color: '#2563EB', fontWeight: 'bold' },
  itemInfo: { flex: 1, paddingRight: 15 },
  itemNo: { fontSize: 14, fontWeight: 'bold', color: '#334155', textAlign: 'right' },
  itemDate: { fontSize: 10, color: '#94A3B8', textAlign: 'right' },
  itemQty: { backgroundColor: '#2563EB', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  qtyText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  tabBar: { height: 80, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#F1F5F9', flexDirection: 'row-reverse', justifyContent: 'space-around', alignItems: 'center', paddingBottom: 10 },
  tabItem: { alignItems: 'center' },
  tabIconContainer: { padding: 8, borderRadius: 16 },
  tabActiveBg: { backgroundColor: '#EFF6FF' },
  tabLabel: { fontSize: 10, fontWeight: '900', color: '#94A3B8', marginTop: 4 },
  tabLabelActive: { color: '#2563EB' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.9)', zIndex: 1000, alignItems: 'center', justifyContent: 'center' },
  overlayText: { marginTop: 15, fontSize: 18, fontWeight: '900', color: '#1E293B' },
  fullScreenBlack: { flex: 1, backgroundColor: '#000' },
  scannerOverlay: { flex: 1, borderLeftWidth: 40, borderRightWidth: 40, borderTopWidth: 100, borderBottomWidth: 150, borderColor: 'rgba(0,0,0,0.5)', alignItems: 'center' },
  scanLine: { width: '80%', height: 2, backgroundColor: '#2563EB', marginTop: 100 },
  cameraControls: { height: 120, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  captureBtn: { width: 70, height: 70, borderRadius: 35, borderWidth: 5, borderColor: '#fff' },
  subHeader: { height: 70, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', flexDirection: 'row-reverse', alignItems: 'center', px: 20, justifyContent: 'space-between' },
  subTitle: { fontSize: 20, fontWeight: '900', color: '#1E293B' },
  galleryItem: { flex: 1, aspectRatio: 1, margin: 5, borderRadius: 20, overflow: 'hidden' },
  galleryImg: { width: '100%', height: '100%' },
  galleryBadge: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' },
  galleryText: { color: '#fff', fontWeight: 'bold' },
  detailsImg: { width: '100%', aspectRatio: 4/3, borderRadius: 30, margin: 20, width: width - 40 },
  formContainer: { padding: 20 },
  label: { fontSize: 12, fontWeight: '900', color: '#94A3B8', marginBottom: 8, textAlign: 'right' },
  input: { height: 60, backgroundColor: '#F8FAFC', borderRadius: 20, px: 20, fontSize: 18, fontWeight: 'bold', color: '#1E293B', textAlign: 'right', borderWidth: 1, borderColor: '#E2E8F0' },
  saveAction: { color: '#2563EB', fontSize: 18, fontWeight: '900' },
  exportBtn: { backgroundColor: '#10B981', flexDirection: 'row-reverse', px: 15, py: 10, borderRadius: 15, gap: 10, alignItems: 'center' },
  exportText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  searchBar: { height: 55, backgroundColor: '#fff', borderRadius: 20, px: 20, marginBottom: 20, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, elevation: 5, textAlign: 'right', fontWeight: 'bold' },
  historyItemLarge: { backgroundColor: '#fff', borderRadius: 30, padding: 20, marginBottom: 15, flexDirection: 'row-reverse', alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 20, elevation: 5 },
  itemIconLarge: { width: 55, height: 55, backgroundColor: '#EFF6FF', borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  itemLetterLarge: { fontSize: 24, fontWeight: 'bold', color: '#2563EB' },
  noLarge: { fontSize: 18, fontWeight: '900', color: '#1E293B', textAlign: 'right' },
  qtyBadge: { backgroundColor: '#1E293B', px: 15, py: 6, borderRadius: 15 },
  qtyTextBadge: { color: '#fff', fontSize: 12, fontWeight: 'black' },
  settingCard: { backgroundColor: '#fff', borderRadius: 30, padding: 10 },
  settingItem: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', p: 15 },
  settingLabel: { fontSize: 16, fontWeight: '900', color: '#1E293B', textAlign: 'right' },
  settingDesc: { fontSize: 12, color: '#94A3B8', textAlign: 'right' },
  toggle: { width: 50, height: 28, borderRadius: 14, backgroundColor: '#E2E8F0', p: 2 },
  toggleActive: { backgroundColor: '#2563EB' },
  toggleCircle: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' },
  toggleCircleActive: { alignSelf: 'flex-start' }
});
