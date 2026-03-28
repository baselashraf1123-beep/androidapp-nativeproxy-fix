import * as SQLite from 'expo-sqlite';
import CryptoJS from 'crypto-js';

const DB_NAME = 'smartlabel_v2.db';
const ENCRYPTION_KEY = 'SmartLabel_AES_Prod_2026'; // Production level key

export class StorageService {
  constructor() {
    this.db = SQLite.openDatabase(DB_NAME);
    this.init();
  }

  init() {
    this.db.transaction(tx => {
      tx.executeSql(
        'CREATE TABLE IF NOT EXISTS history (id TEXT PRIMARY KEY, itemNo TEXT, colorNo TEXT, quantity TEXT, date TEXT, imageUrl TEXT, isManual INTEGER)'
      );
    });
  }

  encrypt(text) {
    return CryptoJS.AES.encrypt(text, ENCRYPTION_KEY).toString();
  }

  decrypt(ciphertext) {
    const bytes = CryptoJS.AES.decrypt(ciphertext, ENCRYPTION_KEY);
    return bytes.toString(CryptoJS.enc.Utf8);
  }

  async addRecord(record) {
    const { id, itemNo, colorNo, quantity, date, imageUrl, isManual } = record;
    const encItemNo = this.encrypt(itemNo);
    const encColorNo = this.encrypt(colorNo);

    return new Promise((resolve, reject) => {
      this.db.transaction(tx => {
        tx.executeSql(
          'INSERT INTO history (id, itemNo, colorNo, quantity, date, imageUrl, isManual) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, encItemNo, encColorNo, quantity, date, imageUrl, isManual ? 1 : 0],
          (_, result) => resolve(result),
          (_, error) => reject(error)
        );
      });
    });
  }

  async getAllRecords() {
    return new Promise((resolve, reject) => {
      this.db.transaction(tx => {
        tx.executeSql(
          'SELECT * FROM history ORDER BY date DESC',
          [],
          (_, { rows }) => {
            const results = rows._array.map(row => ({
              ...row,
              itemNo: this.decrypt(row.itemNo),
              colorNo: this.decrypt(row.colorNo),
              isManual: row.isManual === 1
            }));
            resolve(results);
          },
          (_, error) => reject(error)
        );
      });
    });
  }

  async deleteRecord(id) {
    return new Promise((resolve, reject) => {
      this.db.transaction(tx => {
        tx.executeSql('DELETE FROM history WHERE id = ?', [id], resolve, reject);
      });
    });
  }

  async clearAll() {
    return new Promise((resolve, reject) => {
      this.db.transaction(tx => {
        tx.executeSql('DELETE FROM history', [], resolve, reject);
      });
    });
  }
}

export default new StorageService();
