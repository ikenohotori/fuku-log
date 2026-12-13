const NAME = 'fuku-log', VERSION = 1;
let opened;

export function open() {
  return opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('categories', { keyPath: 'id' }).createIndex('order', 'order');
      db.createObjectStore('items', { keyPath: 'id' }).createIndex('categoryId', 'categoryId');
      db.createObjectStore('days', { keyPath: 'date' });
      db.createObjectStore('feelings', { keyPath: 'id' }).createIndex('recordedAt', 'recordedAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const getAll = store => run(store, 'readonly', s => s.getAll());
export const put = (store, value) => run(store, 'readwrite', s => s.put(value));
export const del = (store, key) => run(store, 'readwrite', s => s.delete(key));
export const bulkPut = (store, values) => run(store, 'readwrite', s => { values.forEach(v => s.put(v)); });
