// src/firebase.ts
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Firebase 콘솔 -> 프로젝트 설정 -> 일반 -> "내 앱" -> SDK 설정 및 구성 에서 복사
const firebaseConfig = {
  apiKey: "AIzaSyAX8AGcd-0g7FIh3t8NKTMyHtGW081PyWo",
  authDomain: "phone-ecf84.firebaseapp.com",
  projectId: "phone-ecf84",
  storageBucket: "phone-ecf84.firebasestorage.app",
  messagingSenderId: "22078015559",
  appId: "1:22078015559:web:d346ebd657ad96ad03c962",
  measurementId: "G-PL75J6BKYH"
};
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);