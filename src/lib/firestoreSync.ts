import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type SnapshotType = '3d_preset' | 'image_prompt' | 'voice_note' | 'chat_note';

export interface StudioSnapshotItem {
  id: string;
  uid: string;
  type: SnapshotType;
  title: string;
  summary: string;
  model?: string;
  tags?: string[];
  metadata?: Record<string, string | number | boolean>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

const VALID_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
];

function sanitizeUsername(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  return cleaned.length >= 2 ? cleaned : `dev_${cleaned}`;
}

export async function ensureFirestoreUserProfile(
  user: User,
  opts?: { username?: string; displayName?: string; preferredModel?: string; theme?: 'dark' | 'light' }
) {
  if (!user.emailVerified || !user.email) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  const safeUsername = sanitizeUsername(opts?.username || user.email.split('@')[0] || 'developer');
  const safeDisplayName = String(opts?.displayName || user.displayName || safeUsername).slice(0, 80);
  const safeModel =
    opts?.preferredModel && VALID_MODELS.includes(opts.preferredModel)
      ? opts.preferredModel
      : 'gemini-4-hydrogen';
  const safeTheme = opts?.theme === 'light' ? 'light' : 'dark';
  const safePhoto = user.photoURL ? String(user.photoURL).slice(0, 1000) : '';

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email.slice(0, 320),
        username: safeUsername,
        displayName: safeDisplayName,
        photoUrl: safePhoto,
        preferredModel: safeModel,
        theme: safeTheme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email: user.email.slice(0, 320),
        username: safeUsername,
        displayName: safeDisplayName,
        photoUrl: safePhoto,
        preferredModel: safeModel,
        theme: safeTheme,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function saveStudioSnapshot(
  user: User,
  input: {
    type: SnapshotType;
    title: string;
    summary: string;
    model?: string;
    tags?: string[];
    metadata?: Record<string, string | number | boolean>;
  }
): Promise<string> {
  if (!user.emailVerified) {
    throw new Error('Akun Google Anda harus terverifikasi untuk menyimpan ke Firestore.');
  }
  await ensureFirestoreUserProfile(user);

  const snapshotId = `snap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${user.uid}/studioSnapshots/${snapshotId}`;
  const safeTags = (input.tags || [])
    .map((t) => String(t).trim().slice(0, 32))
    .filter(Boolean)
    .slice(0, 8);

  const safeMetadata: Record<string, string | number | boolean> = {};
  if (input.metadata) {
    for (const [k, v] of Object.entries(input.metadata).slice(0, 20)) {
      if (typeof v === 'string') safeMetadata[k] = v.slice(0, 300);
      else if (typeof v === 'number' || typeof v === 'boolean') safeMetadata[k] = v;
    }
  }

  try {
    await setDoc(doc(db, 'users', user.uid, 'studioSnapshots', snapshotId), {
      uid: user.uid,
      type: input.type,
      title: String(input.title).trim().slice(0, 120) || 'Studio Snapshot',
      summary: String(input.summary).trim().slice(0, 2000),
      model: String(input.model || '').slice(0, 64),
      tags: safeTags,
      metadata: safeMetadata,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return snapshotId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeStudioSnapshots(
  uid: string,
  typeFilter: SnapshotType | 'all',
  onUpdate: (items: StudioSnapshotItem[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${uid}/studioSnapshots`;
  const baseCol = collection(db, 'users', uid, 'studioSnapshots');
  const q =
    typeFilter === 'all'
      ? query(baseCol, where('uid', '==', uid), orderBy('updatedAt', 'desc'))
      : query(baseCol, where('uid', '==', uid), where('type', '==', typeFilter), orderBy('updatedAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: StudioSnapshotItem[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StudioSnapshotItem, 'id'>),
      }));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function deleteStudioSnapshot(uid: string, snapshotId: string) {
  const path = `users/${uid}/studioSnapshots/${snapshotId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studioSnapshots', snapshotId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
