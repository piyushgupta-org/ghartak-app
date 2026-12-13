const host = "www.gstatic" + ".com";
const path = "/firebasejs/13.4.0/";

const appUrl = "https://" + host + path + "firebase-app.js";
const dbUrl = "https://" + host + path + "firebase-firestore.js";
const authUrl = "https://" + host + path + "firebase-auth.js";

const { initializeApp } = await import(appUrl);
const firestoreModule = await import(dbUrl);
const authModule = await import(authUrl);

const firebaseConfig = {
    apiKey: "AIzaSyDNqT76irK_MGH3n1P3ZvhhdxtlxWJqBLM",
    authDomain: "ghartak-76f06.firebaseapp" + ".com",
    projectId: "ghartak-76f06",
    storageBucket: "ghartak-76f06.firebasestorage" + ".app",
    messagingSenderId: "502855788278",
    appId: "1:502855788278:web:fccbdd8a6e28c5804eaed7"
};

const app = initializeApp(firebaseConfig);
export const db = firestoreModule.getFirestore(app);
export const auth = authModule.getAuth(app);
export const { collection, addDoc, onSnapshot, doc, updateDoc, setDoc, deleteDoc, query, where, getDocs } = firestoreModule;
export const { RecaptchaVerifier, signInWithPhoneNumber, onAuthStateChanged, signOut } = authModule;
