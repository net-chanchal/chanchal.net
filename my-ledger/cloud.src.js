// Login and storage. Every document lives under users/<your uid>/, which only that account may open (see firestore.rules).
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache,persistentLocalCache,persistentSingleTabManager,doc,collection,setDoc,onSnapshot,terminate,clearIndexedDbPersistence,enableNetwork,disableNetwork,waitForPendingWrites} from 'firebase/firestore';
const no=()=>Promise.reject({code:'unavailable'});
// Earlier versions kept an offline copy on computers too. Remove it, unless it still holds entries that were never sent.
async function dropOldCopy(project){
  const name=`firestore/[DEFAULT]/${project}/main`;
  try{if(!(await indexedDB.databases()).some(d=>d.name===name))return false;
    const db=await new Promise((y,n)=>{const r=indexedDB.open(name);r.onsuccess=()=>y(r.result);r.onerror=n});
    const left=db.objectStoreNames.contains('mutations')?await new Promise((y,n)=>{const r=db.transaction('mutations').objectStore('mutations').count();r.onsuccess=()=>y(r.result);r.onerror=n}):0;
    db.close();if(left)return true;indexedDB.deleteDatabase(name);
    for(const k of Object.keys(localStorage))if(k.startsWith('firestore_'))localStorage.removeItem(k)}catch{}
  return false}
// phone: keep an offline copy. A computer reads straight from the server, which leaves Safari's storage idle.
export async function connect(config,onUser,phone){
  const keep=phone||await dropOldCopy(config.projectId);
  const app=initializeApp(config),auth=initializeAuth(app,{persistence:[browserLocalPersistence,indexedDBLocalPersistence]});
  const fs=initializeFirestore(app,{localCache:keep?persistentLocalCache({tabManager:persistentSingleTabManager({forceOwnership:false})}):memoryLocalCache()});
  // Half a minute after the page is hidden, and once everything is sent, drop the connection. Pick it up again on return.
  let t;document.addEventListener('visibilitychange',()=>{clearTimeout(t);
    if(document.hidden)t=setTimeout(async()=>{await waitForPendingWrites(fs).catch(()=>{});if(document.hidden)disableNetwork(fs).catch(()=>{})},30000);
    else enableNetwork(fs).catch(()=>{})});
  const wrap=uid=>({
    merge:(path,data)=>{if(!keep&&!navigator.onLine)return no();
      const w=setDoc(doc(fs,'users',uid,...path.split('/')),data,{merge:true});w.catch(()=>{});
      // With an offline copy the write is already safe on the device. Without one, don't claim it is saved until the server says so.
      return Promise.race([w,new Promise((y,n)=>setTimeout(()=>keep?y():n({code:'unavailable'}),keep?navigator.onLine?5000:0:15000))])},
    watch:(name,next,fail)=>onSnapshot(collection(fs,'users',uid,name),{includeMetadataChanges:true},s=>next({empty:s.empty,fromCache:s.metadata.fromCache,docs:s.docs.map(d=>({id:d.id,data:d.data()}))}),fail)
  });
  onAuthStateChanged(auth,u=>onUser(u&&wrap(u.uid)));
  return{keep,login:(e,p)=>signInWithEmailAndPassword(auth,e,p),
    logout:async()=>{await signOut(auth);await terminate(fs);await clearIndexedDbPersistence(fs).catch(()=>{});location.reload()}};
}
