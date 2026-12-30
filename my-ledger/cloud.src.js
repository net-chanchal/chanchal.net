// Login and storage. Every document lives under users/<your uid>/, which only that account may open (see firestore.rules).
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,setDoc,onSnapshot,terminate,clearIndexedDbPersistence} from 'firebase/firestore';
export function connect(config,onUser){
  const app=initializeApp(config),auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});
  const fs=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
  const wrap=uid=>({
    // Offline, Firestore keeps the write on the device and sends it later, so don't wait for the server for ever.
    merge:(path,data)=>{const w=setDoc(doc(fs,'users',uid,...path.split('/')),data,{merge:true});w.catch(()=>{});
      return Promise.race([w,new Promise(r=>setTimeout(r,navigator.onLine?5000:0))])},
    watch:(name,next,fail)=>onSnapshot(collection(fs,'users',uid,name),{includeMetadataChanges:true},s=>next({empty:s.empty,fromCache:s.metadata.fromCache,docs:s.docs.map(d=>({id:d.id,data:d.data()}))}),fail)
  });
  onAuthStateChanged(auth,u=>onUser(u&&wrap(u.uid)));
  return{login:(e,p)=>signInWithEmailAndPassword(auth,e,p),
    logout:async()=>{await signOut(auth);await terminate(fs);await clearIndexedDbPersistence(fs).catch(()=>{});location.reload()}};
}
