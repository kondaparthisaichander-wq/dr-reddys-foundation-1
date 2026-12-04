import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../firebase';
import {
  type ActivityActionType,
  type ActivityLog,
  type AdminAccount,
  type Batch,
  type BatchStatus,
  type CentreStatus,
  type CompletionStatus,
  DEFAULT_SINGLE_TRAINER,
  type GlobalSettings,
  PRECONFIGURED_CENTRES,
  type ToastNotification,
  type Topic,
  type TopicCompletion,
  type TopicStatus,
  type Trainer,
  type TrainerStatus,
  type TrainingCentre,
  type UserProfile,
  type UserRole,
  type UserSettings,
} from '../types';
import { generateSafeId, getTodayIST, isFutureDateIST } from '../utils/dateUtils';

const LOCAL_STORAGE_KEY = 'aptitude_topic_tracker_local_demo_v1';
const THEME_STORAGE_KEY = 'aptitude_topic_tracker_theme';
// Cloud Firestore enforces a hard limit of 20 get()/exists()/existsAfter() calls per writeBatch.
// Keeping chunks to 8 ensures topicCompletions & batches rules stay well below the 20-lookup ceiling.
const SAFE_RULES_BATCH_SIZE = 8;

interface LocalDemoStore {
  centres: TrainingCentre[];
  trainers: Trainer[];
  batches: Batch[];
  topics: Topic[];
  completions: TopicCompletion[];
  activityLogs: ActivityLog[];
  globalSettings: GlobalSettings;
  userSettings: UserSettings;
}

export interface TrackerContextValue {
  // Auth & Mode
  authReady: boolean;
  storageMode: 'firebase' | 'local';
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  currentRole: UserRole;
  isAdmin: boolean;
  isAuthenticated: boolean;
  linkedTrainer: Trainer | null;
  loadingData: boolean;
  authError: string | null;

  // Auth actions
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  // Core Collections
  centres: TrainingCentre[];
  trainers: Trainer[];
  batches: Batch[];
  topics: Topic[];
  completions: TopicCompletion[];
  activityLogs: ActivityLog[];
  admins: AdminAccount[];
  workspaceUsers: UserProfile[];
  globalSettings: GlobalSettings;
  userSettings: UserSettings;

  // Admin Access Management
  grantAdminRole: (targetUid: string, targetEmail: string) => Promise<void>;
  revokeAdminRole: (targetUid: string) => Promise<void>;

  // Helpers
  getCentreById: (id: string) => TrainingCentre | undefined;
  getTrainerById: (id: string) => Trainer | undefined;
  getBatchById: (id: string) => Batch | undefined;
  getTopicById: (id: string) => Topic | undefined;

  // CRUD: Centres
  addCentre: (input: { centreCode: string; name: string; city: string; status: CentreStatus }) => Promise<TrainingCentre>;
  updateCentre: (id: string, input: { centreCode: string; name: string; city: string; status: CentreStatus }) => Promise<void>;

  // CRUD: Trainers (Single-trainer configuration across all centres)
  updateTrainer: (
    id: string,
    input: {
      trainerCode: string;
      name: string;
      trainingCentreId: string;
      trainingCentreIds: string[];
      email: string;
      status: TrainerStatus;
    }
  ) => Promise<void>;

  // CRUD: Topics
  addTopic: (
    input: { topicCode: string; name: string; category: string; sequenceNumber: number; status: TopicStatus },
    assignBatchIds?: string[]
  ) => Promise<Topic>;
  bulkAddTopics: (
    items: { name: string; category?: string; sequenceNumber?: number; status?: TopicStatus }[],
    assignBatchIds?: string[]
  ) => Promise<number>;
  updateTopic: (
    id: string,
    input: { topicCode: string; name: string; category: string; sequenceNumber: number; status: TopicStatus }
  ) => Promise<void>;
  reorderTopics: (orderedIds: string[]) => Promise<void>;
  assignTopicsToBatches: (topicIds: string[], batchIds: string[]) => Promise<number>;

  // CRUD: Batches
  addBatch: (input: {
    batchCode: string;
    name: string;
    trainingCentreId: string;
    trainerId: string;
    startDate: string;
    endDate: string;
    status: BatchStatus;
  }) => Promise<Batch>;
  updateBatch: (
    id: string,
    input: {
      batchCode: string;
      name: string;
      trainingCentreId: string;
      trainerId: string;
      startDate: string;
      endDate: string;
      status: BatchStatus;
    }
  ) => Promise<void>;
  deleteBatch: (id: string) => Promise<void>;

  // CRUD: Topic Completions
  upsertCompletion: (input: {
    batchId: string;
    topicId: string;
    status: CompletionStatus;
    completionDate: string;
  }) => Promise<void>;
  bulkUpdateCompletions: (input: {
    batchId: string;
    topicIds: string[];
    status: CompletionStatus;
    completionDate: string;
  }) => Promise<number>;
  deleteCompletion: (recordId: string) => Promise<void>;

  // Excel Historical Import
  importHistoricalRecords: (
    records: {
      centreName: string;
      trainerName: string;
      batchName: string;
      batchCode: string;
      topicName: string;
      status: CompletionStatus;
      completionDate: string;
      overwriteConflict?: boolean;
    }[]
  ) => Promise<{ created: number; updated: number; skipped: number; errors: string[] }>;

  // Settings
  saveGlobalSettings: (input: {
    appTitle: string;
    defaultTrainingCentreId: string;
    allowTrainerBatchCreation: boolean;
  }) => Promise<void>;
  saveUserSettings: (input: Partial<UserSettings>) => Promise<void>;
  toggleTheme: () => void;

  // Toasts
  toasts: ToastNotification[];
  pushToast: (type: ToastNotification['type'], title: string, message?: string) => void;
  dismissToast: (id: string) => void;
}

const TrackerContext = createContext<TrackerContextValue | null>(null);

function tsToIso(val: unknown): string {
  if (!val) return '';
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return '';
}

function clamp(str: string, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

function createInitialLocalStore(): LocalDemoStore {
  const now = new Date().toISOString();
  const savedTheme = (typeof window !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY) === 'dark') ? 'dark' : 'light';
  const centres = PRECONFIGURED_CENTRES.map((c) => ({ ...c, createdAt: now, updatedAt: now }));
  const defaultTrainer: Trainer = {
    ...DEFAULT_SINGLE_TRAINER,
    trainingCentreIds: centres.map((c) => c.id),
    createdAt: now,
    updatedAt: now,
  };
  return {
    centres,
    trainers: [defaultTrainer],
    batches: [],
    topics: [],
    completions: [],
    activityLogs: [],
    globalSettings: {
      appTitle: 'Aptitude Topic Tracker',
      defaultTrainingCentreId: 'centre-hyd',
      allowTrainerBatchCreation: true,
      updatedByUid: 'local-admin',
      updatedAt: now,
    },
    userSettings: {
      uid: 'local-admin',
      trainerName: 'Sai Chander',
      defaultTrainingCentreId: 'centre-hyd',
      defaultDashboardView: 'all',
      dateFormat: 'DD/MM/YYYY',
      emailNotifications: true,
      completionAlerts: true,
      theme: savedTheme,
      updatedAt: now,
    },
  };
}

function loadLocalStore(): LocalDemoStore {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createInitialLocalStore();
    const parsed = JSON.parse(raw) as Partial<LocalDemoStore>;
    const base = createInitialLocalStore();
    const resolvedCentres = Array.isArray(parsed.centres) && parsed.centres.length > 0 ? parsed.centres : base.centres;
    const allCentreIds = resolvedCentres.map((c) => c.id);
    const parsedTrainers = Array.isArray(parsed.trainers) && parsed.trainers.length > 0 ? parsed.trainers : base.trainers;
    const primary = parsedTrainers[0];
    const normalizedTrainer: Trainer = {
      ...base.trainers[0],
      ...primary,
      name: primary.name || DEFAULT_SINGLE_TRAINER.name,
      email: primary.email || DEFAULT_SINGLE_TRAINER.email,
      trainingCentreIds:
        Array.isArray(primary.trainingCentreIds) && primary.trainingCentreIds.length > 0
          ? primary.trainingCentreIds
          : allCentreIds,
    };
    const normalizedBatches = Array.isArray(parsed.batches)
      ? parsed.batches.map((b) => ({
          ...b,
          trainerId: normalizedTrainer.id,
          trainerName: normalizedTrainer.name,
          trainerEmail: normalizedTrainer.email,
        }))
      : [];
    const normalizedCompletions = Array.isArray(parsed.completions)
      ? parsed.completions.map((c) => ({
          ...c,
          trainerId: normalizedTrainer.id,
          trainerEmail: normalizedTrainer.email,
        }))
      : [];
    return {
      centres: resolvedCentres,
      trainers: [normalizedTrainer],
      batches: normalizedBatches,
      topics: Array.isArray(parsed.topics) ? parsed.topics : [],
      completions: normalizedCompletions,
      activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
      globalSettings: parsed.globalSettings ? { ...base.globalSettings, ...parsed.globalSettings } : base.globalSettings,
      userSettings: parsed.userSettings ? { ...base.userSettings, ...parsed.userSettings } : base.userSettings,
    };
  } catch {
    return createInitialLocalStore();
  }
}

export function TrackerProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [storageMode] = useState<'firebase' | 'local'>('firebase');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [centres, setCentres] = useState<TrainingCentre[]>(() =>
    PRECONFIGURED_CENTRES.map((c) => ({ ...c, createdAt: '', updatedAt: '' }))
  );
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [completions, setCompletions] = useState<TopicCompletion[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [workspaceUsers, setWorkspaceUsers] = useState<UserProfile[]>([]);

  const [globalSettings, setGlobalSettings] = useState<GlobalSettings>({
    appTitle: 'Aptitude Topic Tracker',
    defaultTrainingCentreId: 'centre-hyd',
    allowTrainerBatchCreation: true,
    updatedByUid: '',
    updatedAt: '',
  });

  const [userSettings, setUserSettings] = useState<UserSettings>(() => {
    const savedTheme = typeof window !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    return {
      uid: '',
      trainerName: '',
      defaultTrainingCentreId: 'centre-hyd',
      defaultDashboardView: 'all',
      dateFormat: 'DD/MM/YYYY',
      emailNotifications: true,
      completionAlerts: true,
      theme: savedTheme,
      recordsPerPage: 25,
      updatedAt: '',
    };
  });

  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const seededRef = useRef(false);

  const pushToast = useCallback((type: ToastNotification['type'], title: string, message?: string) => {
    const id = generateSafeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Keep <html> dark class synchronized with userSettings.theme
  useEffect(() => {
    const isDark = userSettings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, userSettings.theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [userSettings.theme]);

  // Keep document title synchronized with globalSettings.appTitle
  useEffect(() => {
    if (globalSettings.appTitle) {
      document.title = globalSettings.appTitle;
    }
  }, [globalSettings.appTitle]);

  // Persist local demo state whenever in local mode
  const persistLocal = useCallback(
    (next: Partial<LocalDemoStore>) => {
      if (storageMode !== 'local') return;
      try {
        const current = loadLocalStore();
        const merged: LocalDemoStore = { ...current, ...next };
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // Ignore storage error
      }
    },
    [storageMode]
  );

  // Firebase Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthError('Authentication service is not configured for this environment.');
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (!user) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }

      setLoadingData(true);

      try {
        const emailLower = (user.email ?? '').toLowerCase();
        const isBootstrap = Boolean(user.emailVerified && emailLower === BOOTSTRAP_ADMIN_EMAIL.toLowerCase());

        let isAdminDoc = false;
        if (!isBootstrap) {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', user.uid));
            isAdminDoc = adminSnap.exists();
          } catch {
            isAdminDoc = false;
          }
        }

        const role: UserRole = isBootstrap || isAdminDoc ? 'admin' : 'trainer';

        // Match trainer record by email if signed-in user is a trainer
        let matchedTrainer: Trainer | null = null;
        if (emailLower) {
          try {
            const tQuery = query(collection(db, 'trainers'), where('email', '==', emailLower));
            const tSnap = await getDocs(tQuery);
            if (!tSnap.empty) {
              const d = tSnap.docs[0].data();
              matchedTrainer = {
                id: String(d.id ?? tSnap.docs[0].id),
                trainerCode: String(d.trainerCode ?? ''),
                name: String(d.name ?? ''),
                trainingCentreId: String(d.trainingCentreId ?? 'centre-hyd'),
                trainingCentreIds:
                  Array.isArray(d.trainingCentreIds) && d.trainingCentreIds.length > 0
                    ? d.trainingCentreIds.map(String)
                    : [String(d.trainingCentreId ?? 'centre-hyd')],
                email: String(d.email ?? ''),
                status: (d.status as TrainerStatus) ?? 'Active',
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            }
          } catch {
            // Non-blocking if no trainer record exists yet
          }
        }

        const userRef = doc(db, 'users', user.uid);
        const existingSnap = await getDoc(userRef);
        const nowIso = new Date().toISOString();

        const resolvedDisplayName = clamp(
          matchedTrainer?.name || user.displayName || emailLower.split('@')[0] || 'User',
          120
        );
        const resolvedTrainerId = matchedTrainer?.id ?? '';
        const resolvedCentreId = matchedTrainer?.trainingCentreId ?? (role === 'admin' ? 'centre-hyd' : '');

        if (!existingSnap.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            email: emailLower,
            displayName: resolvedDisplayName,
            role,
            trainerId: resolvedTrainerId,
            trainingCentreId: resolvedCentreId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingData = existingSnap.data();
          const updateFields: Record<string, unknown> = {
            displayName: resolvedDisplayName,
            trainerId: resolvedTrainerId || String(existingData.trainerId ?? ''),
            trainingCentreId: resolvedCentreId || String(existingData.trainingCentreId ?? ''),
            updatedAt: serverTimestamp(),
          };
          if (role === 'admin' && existingData.role !== 'admin') {
            updateFields.role = 'admin';
          }
          await updateDoc(userRef, updateFields);
        }

        const profile: UserProfile = {
          uid: user.uid,
          email: emailLower,
          displayName: resolvedDisplayName,
          role,
          trainerId: resolvedTrainerId,
          trainingCentreId: resolvedCentreId,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setUserProfile(profile);

        // Ensure preconfigured 4 centres, single trainer Sai Chander across all centres, and global settings exist
        if (role === 'admin' && !seededRef.current) {
          seededRef.current = true;
          try {
            const centresSnap = await getDocs(collection(db, 'trainingCentres'));
            let allCentreIds: string[] = [];
            if (centresSnap.empty) {
              const wb = writeBatch(db);
              for (const c of PRECONFIGURED_CENTRES) {
                wb.set(doc(db, 'trainingCentres', c.id), {
                  ...c,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
              await wb.commit();
              allCentreIds = PRECONFIGURED_CENTRES.map((c) => c.id);
            } else {
              allCentreIds = centresSnap.docs.map((d) => String(d.data().id ?? d.id));
            }

            // Ensure single trainer Sai Chander is allocated across all centres with one email
            const trainersSnap = await getDocs(collection(db, 'trainers'));
            let primaryTrainerId = DEFAULT_SINGLE_TRAINER.id;
            let primaryTrainerName = DEFAULT_SINGLE_TRAINER.name;
            let primaryTrainerEmail = DEFAULT_SINGLE_TRAINER.email;

            if (trainersSnap.empty) {
              await setDoc(doc(db, 'trainers', DEFAULT_SINGLE_TRAINER.id), {
                ...DEFAULT_SINGLE_TRAINER,
                trainingCentreId: allCentreIds[0] || 'centre-hyd',
                trainingCentreIds: allCentreIds,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              const primaryDoc =
                trainersSnap.docs.find((d) => String(d.data().name ?? '').toLowerCase() === 'sai chander') ??
                trainersSnap.docs[0];
              const pData = primaryDoc.data();
              primaryTrainerId = primaryDoc.id;
              primaryTrainerName = 'Sai Chander';
              primaryTrainerEmail = String(pData.email || DEFAULT_SINGLE_TRAINER.email).toLowerCase();

              const existingIds = Array.isArray(pData.trainingCentreIds)
                ? pData.trainingCentreIds.map(String)
                : [];
              const missingCentre = allCentreIds.some((cid) => !existingIds.includes(cid));
              if (missingCentre || String(pData.name ?? '') !== 'Sai Chander') {
                const existingPrimary = String(pData.trainingCentreId || '');
                const validPrimaryCentreId = allCentreIds.includes(existingPrimary)
                  ? existingPrimary
                  : allCentreIds[0] || 'centre-hyd';
                await updateDoc(doc(db, 'trainers', primaryDoc.id), {
                  name: 'Sai Chander',
                  trainingCentreId: validPrimaryCentreId,
                  trainingCentreIds: Array.from(new Set([...existingIds, ...allCentreIds])),
                  updatedAt: serverTimestamp(),
                });
              }
              // Remove any extra duplicate trainer records so only the single trainer exists
              for (const extraDoc of trainersSnap.docs) {
                if (extraDoc.id !== primaryDoc.id) {
                  await deleteDoc(doc(db, 'trainers', extraDoc.id));
                }
              }
            }

            // Re-link any existing batches & topic completions pointing to older/duplicate trainer IDs
            const batchesSnap = await getDocs(collection(db, 'batches'));
            const staleBatches = batchesSnap.docs.filter((d) => {
              const b = d.data();
              return (
                String(b.trainerId ?? '') !== primaryTrainerId ||
                String(b.trainerName ?? '') !== primaryTrainerName ||
                String(b.trainerEmail ?? '').toLowerCase() !== primaryTrainerEmail
              );
            });
            for (let i = 0; i < staleBatches.length; i += SAFE_RULES_BATCH_SIZE) {
              const wb = writeBatch(db);
              for (const bDoc of staleBatches.slice(i, i + SAFE_RULES_BATCH_SIZE)) {
                wb.update(doc(db, 'batches', bDoc.id), {
                  trainerId: primaryTrainerId,
                  trainerName: primaryTrainerName,
                  trainerEmail: primaryTrainerEmail,
                  updatedAt: serverTimestamp(),
                });
              }
              await wb.commit();
            }

            const completionsSnap = await getDocs(collection(db, 'topicCompletions'));
            const staleCompletions = completionsSnap.docs.filter((d) => {
              const c = d.data();
              return (
                String(c.trainerId ?? '') !== primaryTrainerId ||
                String(c.trainerEmail ?? '').toLowerCase() !== primaryTrainerEmail
              );
            });
            for (let i = 0; i < staleCompletions.length; i += SAFE_RULES_BATCH_SIZE) {
              const wb = writeBatch(db);
              for (const cDoc of staleCompletions.slice(i, i + SAFE_RULES_BATCH_SIZE)) {
                wb.update(doc(db, 'topicCompletions', cDoc.id), {
                  trainerId: primaryTrainerId,
                  trainerEmail: primaryTrainerEmail,
                  updatedByUid: user.uid,
                  updatedAt: serverTimestamp(),
                });
              }
              await wb.commit();
            }

            const globalRef = doc(db, 'appSettings', 'global');
            const globalSnap = await getDoc(globalRef);
            if (!globalSnap.exists()) {
              await setDoc(globalRef, {
                appTitle: 'Aptitude Topic Tracker',
                defaultTrainingCentreId: 'centre-hyd',
                allowTrainerBatchCreation: true,
                updatedByUid: user.uid,
                updatedAt: serverTimestamp(),
              });
            }

            // Clean up any stale /users/{uid} records still marked role:'admin' after primary admin migration
            try {
              const [usersSnap, adminsSnap] = await Promise.all([
                getDocs(collection(db, 'users')),
                getDocs(collection(db, 'admins')),
              ]);
              const activeAdminUids = new Set(adminsSnap.docs.map((d) => d.id));
              const bootstrapLower = BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
              for (const uDoc of usersSnap.docs) {
                const uData = uDoc.data();
                const uEmail = String(uData.email ?? '').toLowerCase();
                if (
                  uData.role === 'admin' &&
                  uDoc.id !== user.uid &&
                  uEmail !== bootstrapLower &&
                  !activeAdminUids.has(uDoc.id)
                ) {
                  await updateDoc(doc(db, 'users', uDoc.id), {
                    role: 'trainer',
                    updatedAt: serverTimestamp(),
                  });
                }
              }
            } catch {
              // Non-blocking cleanup
            }
          } catch (seedErr) {
            console.error('Initial seed warning:', seedErr);
          }
        }
      } catch (err) {
        console.error('Auth profile sync error:', err);
        setAuthError(err instanceof Error ? err.message : 'Unable to complete sign-in setup.');
      } finally {
        setAuthReady(true);
        setLoadingData(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Firestore real-time subscriptions when authenticated in Firebase mode
  useEffect(() => {
    if (storageMode !== 'firebase' || !authReady || !firebaseUser || !userProfile) {
      return;
    }

    setLoadingData(true);
    const unsubs: (() => void)[] = [];
    const emailLower = userProfile.email.toLowerCase();
    const isAdminUser = userProfile.role === 'admin';

    // 1. Training Centres
    unsubs.push(
      onSnapshot(
        collection(db, 'trainingCentres'),
        (snap) => {
          const list: TrainingCentre[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              centreCode: String(data.centreCode ?? ''),
              name: String(data.name ?? ''),
              city: String(data.city ?? ''),
              status: (data.status as CentreStatus) ?? 'Active',
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          list.sort((a, b) => a.name.localeCompare(b.name));
          setCentres(list);
          setLoadingData(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'trainingCentres')
      )
    );

    // 2. Trainers (Admin lists all; Trainer lists only their own email record)
    const trainersRef = isAdminUser
      ? collection(db, 'trainers')
      : query(collection(db, 'trainers'), where('email', '==', emailLower));
    unsubs.push(
      onSnapshot(
        trainersRef,
        (snap) => {
          const list: Trainer[] = snap.docs.map((d) => {
            const data = d.data();
            const fallbackId = String(data.trainingCentreId ?? 'centre-hyd');
            const parsedIds =
              Array.isArray(data.trainingCentreIds) && data.trainingCentreIds.length > 0
                ? data.trainingCentreIds.map(String)
                : [fallbackId];
            return {
              id: String(data.id ?? d.id),
              trainerCode: String(data.trainerCode ?? ''),
              name: String(data.name ?? ''),
              trainingCentreId: fallbackId,
              trainingCentreIds: parsedIds,
              email: String(data.email ?? ''),
              status: (data.status as TrainerStatus) ?? 'Active',
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          list.sort((a, b) => a.name.localeCompare(b.name));
          setTrainers(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'trainers')
      )
    );

    // 3. Topics (Centralized master list)
    unsubs.push(
      onSnapshot(
        collection(db, 'topics'),
        (snap) => {
          const list: Topic[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              topicCode: String(data.topicCode ?? ''),
              name: String(data.name ?? ''),
              category: String(data.category ?? ''),
              sequenceNumber: Number(data.sequenceNumber ?? 1),
              status: (data.status as TopicStatus) ?? 'Active',
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          list.sort((a, b) => a.sequenceNumber - b.sequenceNumber);
          setTopics(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'topics')
      )
    );

    // 4. Batches (Admin lists all; Trainer lists only batches assigned to their email)
    const batchesRef = isAdminUser
      ? collection(db, 'batches')
      : query(collection(db, 'batches'), where('trainerEmail', '==', emailLower));
    unsubs.push(
      onSnapshot(
        batchesRef,
        (snap) => {
          const list: Batch[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              batchCode: String(data.batchCode ?? ''),
              name: String(data.name ?? ''),
              trainingCentreId: String(data.trainingCentreId ?? ''),
              trainerId: String(data.trainerId ?? ''),
              trainerName: String(data.trainerName ?? ''),
              trainerEmail: String(data.trainerEmail ?? ''),
              startDate: String(data.startDate ?? ''),
              endDate: String(data.endDate ?? ''),
              status: (data.status as BatchStatus) ?? 'Active',
              createdByUid: String(data.createdByUid ?? ''),
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setBatches(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'batches')
      )
    );

    // 5. Topic Completions (Admin lists all; Trainer lists only their assigned records)
    const completionsRef = isAdminUser
      ? collection(db, 'topicCompletions')
      : query(collection(db, 'topicCompletions'), where('trainerEmail', '==', emailLower));
    unsubs.push(
      onSnapshot(
        completionsRef,
        (snap) => {
          const list: TopicCompletion[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              topicId: String(data.topicId ?? ''),
              batchId: String(data.batchId ?? ''),
              trainerId: String(data.trainerId ?? ''),
              trainerEmail: String(data.trainerEmail ?? ''),
              trainingCentreId: String(data.trainingCentreId ?? ''),
              status: (data.status as CompletionStatus) ?? 'Not Started',
              completionDate: String(data.completionDate ?? ''),
              updatedBy: String(data.updatedBy ?? ''),
              updatedByUid: String(data.updatedByUid ?? ''),
              createdAt: tsToIso(data.createdAt),
              updatedAt: tsToIso(data.updatedAt),
            };
          });
          setCompletions(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'topicCompletions')
      )
    );

    // 6. Activity Logs
    const logsRef = isAdminUser
      ? collection(db, 'activityLogs')
      : query(collection(db, 'activityLogs'), where('actorUid', '==', userProfile.uid));
    unsubs.push(
      onSnapshot(
        logsRef,
        (snap) => {
          const list: ActivityLog[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              actionType: data.actionType as ActivityActionType,
              description: String(data.description ?? ''),
              trainerName: String(data.trainerName ?? ''),
              trainingCentreId: String(data.trainingCentreId ?? ''),
              trainingCentreName: String(data.trainingCentreName ?? ''),
              actorUid: String(data.actorUid ?? ''),
              actorEmail: String(data.actorEmail ?? ''),
              timestamp: tsToIso(data.timestamp),
            };
          });
          list.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
          setActivityLogs(list.slice(0, 150));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
      )
    );

    // 7. Global Settings
    unsubs.push(
      onSnapshot(
        doc(db, 'appSettings', 'global'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            setGlobalSettings({
              appTitle: String(data.appTitle ?? 'Aptitude Topic Tracker'),
              defaultTrainingCentreId: String(data.defaultTrainingCentreId ?? 'centre-hyd'),
              allowTrainerBatchCreation: Boolean(data.allowTrainerBatchCreation ?? true),
              updatedByUid: String(data.updatedByUid ?? ''),
              updatedAt: tsToIso(data.updatedAt),
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'appSettings/global')
      )
    );

    // 8. Personal User Settings
    unsubs.push(
      onSnapshot(
        doc(db, 'userSettings', userProfile.uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            setUserSettings({
              uid: userProfile.uid,
              trainerName: String(data.trainerName ?? userProfile.displayName),
              defaultTrainingCentreId: String(
                data.defaultTrainingCentreId ?? userProfile.trainingCentreId ?? 'centre-hyd'
              ),
              defaultDashboardView: (data.defaultDashboardView as UserSettings['defaultDashboardView']) ?? 'all',
              dateFormat: (data.dateFormat as UserSettings['dateFormat']) ?? 'DD/MM/YYYY',
              emailNotifications: Boolean(data.emailNotifications ?? true),
              completionAlerts: Boolean(data.completionAlerts ?? true),
              theme: (data.theme as 'light' | 'dark') ?? 'light',
              recordsPerPage: typeof data.recordsPerPage === 'number' && data.recordsPerPage >= 10 && data.recordsPerPage <= 100
                ? data.recordsPerPage
                : 25,
              updatedAt: tsToIso(data.updatedAt),
            });
          } else {
            setUserSettings((prev) => ({
              ...prev,
              uid: userProfile.uid,
              trainerName: userProfile.displayName,
              defaultTrainingCentreId: userProfile.trainingCentreId || 'centre-hyd',
              defaultDashboardView: userProfile.role === 'trainer' ? 'my_batches' : 'all',
              recordsPerPage: prev.recordsPerPage ?? 25,
            }));
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `userSettings/${userProfile.uid}`)
      )
    );

    // 9. Admin-only collections: Admins & Workspace Users
    if (isAdminUser) {
      unsubs.push(
        onSnapshot(
          collection(db, 'admins'),
          (snap) => {
            const list: AdminAccount[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                uid: String(data.uid ?? d.id),
                email: String(data.email ?? ''),
                grantedByUid: String(data.grantedByUid ?? ''),
                createdAt: tsToIso(data.createdAt),
              };
            });
            setAdmins(list);
          },
          (err) => console.error('Admins list warning:', err)
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            const list: UserProfile[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                uid: String(data.uid ?? d.id),
                email: String(data.email ?? ''),
                displayName: String(data.displayName ?? ''),
                role: (data.role as UserRole) ?? 'trainer',
                trainerId: String(data.trainerId ?? ''),
                trainingCentreId: String(data.trainingCentreId ?? ''),
                createdAt: tsToIso(data.createdAt),
                updatedAt: tsToIso(data.updatedAt),
              };
            });
            list.sort((a, b) => a.displayName.localeCompare(b.displayName));
            setWorkspaceUsers(list);
          },
          (err) => console.error('Users list warning:', err)
        )
      );
    } else {
      setAdmins([]);
      setWorkspaceUsers([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [storageMode, authReady, firebaseUser, userProfile]);

  const linkedTrainer = useMemo(() => {
    if (!userProfile) return null;
    if (userProfile.trainerId) {
      const byId = trainers.find((t) => t.id === userProfile.trainerId);
      if (byId) return byId;
    }
    const emailLower = userProfile.email.toLowerCase();
    return trainers.find((t) => t.email.toLowerCase() === emailLower) ?? null;
  }, [userProfile, trainers]);

  const currentRole: UserRole = userProfile?.role ?? 'trainer';
  const isAdmin = currentRole === 'admin';
  const isAuthenticated = Boolean(firebaseUser && userProfile);

  const visibleBatches = batches;
  const visibleCompletions = completions;

  const getCentreById = useCallback((id: string) => centres.find((c) => c.id === id), [centres]);
  const getTrainerById = useCallback((id: string) => trainers.find((t) => t.id === id), [trainers]);
  const getBatchById = useCallback((id: string) => visibleBatches.find((b) => b.id === id), [visibleBatches]);
  const getTopicById = useCallback((id: string) => topics.find((t) => t.id === id), [topics]);

  // Activity Logger
  const recordActivity = useCallback(
    async (actionType: ActivityActionType, description: string, trainingCentreId?: string) => {
      const id = generateSafeId('log');
      const centreObj = trainingCentreId ? centres.find((c) => c.id === trainingCentreId) : undefined;
      const actorName = clamp(
        linkedTrainer?.name || userSettings.trainerName || userProfile?.displayName || (isAdmin ? 'Administrator' : 'Trainer'),
        120
      );
      const actorUid = storageMode === 'local' ? (isAdmin ? 'local-admin' : `local-${linkedTrainer?.id || 'trainer'}`) : (firebaseUser?.uid ?? 'unknown');
      const actorEmail = storageMode === 'local' ? (linkedTrainer?.email || 'demo@local.browser') : (firebaseUser?.email?.toLowerCase() ?? '');
      const cId = clamp(trainingCentreId || linkedTrainer?.trainingCentreId || '', 128);
      const cName = clamp(centreObj?.name || 'All Centres', 100);
      const safeDesc = clamp(description, 400);

      if (storageMode === 'local') {
        const entry: ActivityLog = {
          id,
          actionType,
          description: safeDesc,
          trainerName: actorName,
          trainingCentreId: cId,
          trainingCentreName: cName,
          actorUid,
          actorEmail,
          timestamp: new Date().toISOString(),
        };
        setActivityLogs((prev) => {
          const next = [entry, ...prev].slice(0, 150);
          persistLocal({ activityLogs: next });
          return next;
        });
        return;
      }

      try {
        await setDoc(doc(db, 'activityLogs', id), {
          id,
          actionType,
          description: safeDesc,
          trainerName: actorName,
          trainingCentreId: cId,
          trainingCentreName: cName,
          actorUid,
          actorEmail,
          timestamp: serverTimestamp(),
        });
      } catch (err) {
        console.error('Failed to record activity log:', err);
      }
    },
    [centres, linkedTrainer, userSettings.trainerName, userProfile, isAdmin, storageMode, firebaseUser, persistLocal]
  );

  // Auth Actions
  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
        pushToast('error', 'Sign-in Failed', 'Please try again using your authorized Google account.');
      }
    }
  }, [pushToast]);

  const logout = useCallback(async () => {
    if (firebaseUser) {
      await signOut(auth);
    }
    setUserProfile(null);
    setFirebaseUser(null);
    setAdmins([]);
    setWorkspaceUsers([]);
  }, [firebaseUser]);

  const grantAdminRole = useCallback(
    async (targetUid: string, targetEmail: string) => {
      if (!isAdmin || !firebaseUser) throw new Error('Administrator privileges are required.');
      const cleanEmail = clamp(targetEmail.trim().toLowerCase(), 200);
      if (!targetUid || !cleanEmail) throw new Error('Valid user account is required.');
      try {
        await setDoc(doc(db, 'admins', targetUid), {
          uid: targetUid,
          email: cleanEmail,
          grantedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'users', targetUid), {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
        pushToast('success', 'Administrator Granted', `${cleanEmail} now has administrator access.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `admins/${targetUid}`);
      }
    },
    [isAdmin, firebaseUser, pushToast]
  );

  const revokeAdminRole = useCallback(
    async (targetUid: string) => {
      if (!isAdmin || !firebaseUser) throw new Error('Administrator privileges are required.');
      if (targetUid === firebaseUser.uid) {
        throw new Error('You cannot revoke your own administrator access.');
      }
      try {
        await deleteDoc(doc(db, 'admins', targetUid));
        await updateDoc(doc(db, 'users', targetUid), {
          role: 'trainer',
          updatedAt: serverTimestamp(),
        });
        pushToast('success', 'Administrator Revoked', 'Administrator privileges have been removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
      }
    },
    [isAdmin, firebaseUser, pushToast]
  );

  // ---------------------------------------------------------------------------
  // CRUD: Training Centres
  // ---------------------------------------------------------------------------
  const addCentre = useCallback(
    async (input: { centreCode: string; name: string; city: string; status: CentreStatus }) => {
      if (!isAdmin) throw new Error('Only administrators can add training centres.');
      const nameClean = clamp(input.name, 100);
      if (centres.some((c) => c.name.toLowerCase() === nameClean.toLowerCase())) {
        throw new Error(`Training centre "${nameClean}" already exists.`);
      }
      const id = generateSafeId('centre');
      const nowIso = new Date().toISOString();
      const record: TrainingCentre = {
        id,
        centreCode: clamp(input.centreCode || `CTR-${nameClean.slice(0, 3).toUpperCase()}`, 32),
        name: nameClean,
        city: clamp(input.city || nameClean, 100),
        status: input.status,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (storageMode === 'local') {
        setCentres((prev) => {
          const next = [...prev, record].sort((a, b) => a.name.localeCompare(b.name));
          persistLocal({ centres: next });
          return next;
        });
        // Automatically allocate the single trainer to the newly added centre
        setTrainers((prev) => {
          const next = prev.map((t) => ({
            ...t,
            trainingCentreIds: Array.from(new Set([...(t.trainingCentreIds || [t.trainingCentreId]), id])),
            updatedAt: new Date().toISOString(),
          }));
          persistLocal({ trainers: next });
          return next;
        });
      } else {
        try {
          await setDoc(doc(db, 'trainingCentres', id), {
            ...record,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          // Automatically allocate the single trainer to the newly added centre
          const primaryTrainer = trainers[0];
          if (primaryTrainer) {
            const nextIds = Array.from(
              new Set([...(primaryTrainer.trainingCentreIds || [primaryTrainer.trainingCentreId]), id])
            );
            await updateDoc(doc(db, 'trainers', primaryTrainer.id), {
              trainingCentreIds: nextIds,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `trainingCentres/${id}`);
        }
      }

      await recordActivity('CENTRE_ADDED', `Added training centre ${record.name} (${record.centreCode})`, id);
      pushToast('success', 'Training Centre Added', `${record.name} is now active and allocated to ${trainers[0]?.name || 'Sai Chander'}.`);
      return record;
    },
    [isAdmin, centres, trainers, storageMode, persistLocal, recordActivity, pushToast]
  );

  const updateCentre = useCallback(
    async (id: string, input: { centreCode: string; name: string; city: string; status: CentreStatus }) => {
      if (!isAdmin) throw new Error('Only administrators can update training centres.');
      const clean = {
        centreCode: clamp(input.centreCode, 32),
        name: clamp(input.name, 100),
        city: clamp(input.city, 100),
        status: input.status,
      };

      if (storageMode === 'local') {
        setCentres((prev) => {
          const next = prev
            .map((c) => (c.id === id ? { ...c, ...clean, updatedAt: new Date().toISOString() } : c))
            .sort((a, b) => a.name.localeCompare(b.name));
          persistLocal({ centres: next });
          return next;
        });
      } else {
        try {
          await updateDoc(doc(db, 'trainingCentres', id), {
            ...clean,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `trainingCentres/${id}`);
        }
      }

      await recordActivity('CENTRE_UPDATED', `Updated training centre ${clean.name} (Status: ${clean.status})`, id);
      pushToast('success', 'Training Centre Updated', `${clean.name} saved.`);
    },
    [isAdmin, storageMode, persistLocal, recordActivity, pushToast]
  );

  // ---------------------------------------------------------------------------
  // CRUD: Trainers (Single Trainer across all Training Centres)
  // ---------------------------------------------------------------------------
  const updateTrainer = useCallback(
    async (
      id: string,
      input: {
        trainerCode: string;
        name: string;
        trainingCentreId: string;
        trainingCentreIds: string[];
        email: string;
        status: TrainerStatus;
      }
    ) => {
      if (!isAdmin) throw new Error('Only administrators can update trainer details.');
      const resolvedIds = Array.from(
        new Set((input.trainingCentreIds || []).filter((cid) => Boolean(cid)))
      );
      if (resolvedIds.length === 0) {
        throw new Error('Select at least one training centre for the trainer.');
      }
      const primaryCentreId = resolvedIds.includes(input.trainingCentreId)
        ? input.trainingCentreId
        : resolvedIds[0];

      const clean = {
        trainerCode: clamp(input.trainerCode, 32),
        name: clamp(input.name, 120),
        trainingCentreId: primaryCentreId,
        trainingCentreIds: resolvedIds,
        email: clamp(input.email.toLowerCase(), 200),
        status: input.status,
      };

      // Note: Updating trainer details preserves all historical topicCompletions and syncs trainer metadata!
      if (storageMode === 'local') {
        const nowIso = new Date().toISOString();
        setTrainers((prev) => {
          const next = prev
            .map((t) => (t.id === id ? { ...t, ...clean, updatedAt: nowIso } : t))
            .sort((a, b) => a.name.localeCompare(b.name));
          persistLocal({ trainers: next });
          return next;
        });
        setBatches((prev) => {
          const next = prev.map((b) => ({
            ...b,
            trainerId: id,
            trainerName: clean.name,
            trainerEmail: clean.email,
            updatedAt: nowIso,
          }));
          persistLocal({ batches: next });
          return next;
        });
        setCompletions((prev) => {
          const next = prev.map((c) => ({
            ...c,
            trainerId: id,
            trainerEmail: clean.email,
            updatedAt: nowIso,
          }));
          persistLocal({ completions: next });
          return next;
        });
      } else {
        try {
          await updateDoc(doc(db, 'trainers', id), {
            ...clean,
            updatedAt: serverTimestamp(),
          });
          // Keep existing batches and completions synced with the single trainer's ID, name, and email
          const staleBatches = batches.filter(
            (b) => b.trainerId !== id || b.trainerName !== clean.name || b.trainerEmail !== clean.email
          );
          for (let i = 0; i < staleBatches.length; i += SAFE_RULES_BATCH_SIZE) {
            const wb = writeBatch(db);
            for (const b of staleBatches.slice(i, i + SAFE_RULES_BATCH_SIZE)) {
              wb.update(doc(db, 'batches', b.id), {
                trainerId: id,
                trainerName: clean.name,
                trainerEmail: clean.email,
                updatedAt: serverTimestamp(),
              });
            }
            await wb.commit();
          }
          if (firebaseUser) {
            const staleCompletions = completions.filter(
              (c) => c.trainerId !== id || c.trainerEmail !== clean.email
            );
            for (let i = 0; i < staleCompletions.length; i += SAFE_RULES_BATCH_SIZE) {
              const wb = writeBatch(db);
              for (const c of staleCompletions.slice(i, i + SAFE_RULES_BATCH_SIZE)) {
                wb.update(doc(db, 'topicCompletions', c.id), {
                  trainerId: id,
                  trainerEmail: clean.email,
                  updatedByUid: firebaseUser.uid,
                  updatedAt: serverTimestamp(),
                });
              }
              await wb.commit();
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `trainers/${id}`);
        }
      }

      await recordActivity(
        'TRAINER_UPDATED',
        `Updated trainer ${clean.name} across ${resolvedIds.length} training centre(s) (Status: ${clean.status})`,
        clean.trainingCentreId
      );
      pushToast('success', 'Trainer Updated', `${clean.name} saved across ${resolvedIds.length} centre(s).`);
    },
    [isAdmin, storageMode, batches, completions, firebaseUser, persistLocal, recordActivity, pushToast]
  );

  // ---------------------------------------------------------------------------
  // CRUD: Topics & Batch Assignment
  // ---------------------------------------------------------------------------
  const assignTopicsToBatches = useCallback(
    async (topicIds: string[], batchIds: string[]): Promise<number> => {
      if (topicIds.length === 0 || batchIds.length === 0) return 0;
      const existingKeys = new Set(completions.map((c) => c.id));
      const nowIso = new Date().toISOString();
      const actorName = clamp(linkedTrainer?.name || userProfile?.displayName || 'Administrator', 120);
      const actorUid = storageMode === 'local' ? 'local-admin' : (firebaseUser?.uid ?? 'admin');

      const toCreate: TopicCompletion[] = [];
      for (const batchId of batchIds) {
        const batch = batches.find((b) => b.id === batchId);
        if (!batch) continue;
        for (const topicId of topicIds) {
          const recordId = `${batchId}__${topicId}`;
          if (existingKeys.has(recordId)) continue;
          existingKeys.add(recordId);
          toCreate.push({
            id: recordId,
            topicId,
            batchId,
            trainerId: batch.trainerId,
            trainerEmail: batch.trainerEmail,
            trainingCentreId: batch.trainingCentreId,
            status: 'Not Started',
            completionDate: '',
            updatedBy: actorName,
            updatedByUid: actorUid,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      if (toCreate.length === 0) return 0;

      if (storageMode === 'local') {
        setCompletions((prev) => {
          const next = [...prev, ...toCreate];
          persistLocal({ completions: next });
          return next;
        });
      } else {
        // Chunk safely under Firestore's 20 security-rule document lookup limit per writeBatch
        for (let i = 0; i < toCreate.length; i += SAFE_RULES_BATCH_SIZE) {
          const chunk = toCreate.slice(i, i + SAFE_RULES_BATCH_SIZE);
          const wb = writeBatch(db);
          for (const rec of chunk) {
            wb.set(doc(db, 'topicCompletions', rec.id), {
              ...rec,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          try {
            await wb.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, 'topicCompletions');
          }
        }
      }

      pushToast('success', 'Topics Assigned', `Created ${toCreate.length} new topic assignment(s) across selected batches.`);
      return toCreate.length;
    },
    [completions, batches, linkedTrainer, userProfile, storageMode, firebaseUser, persistLocal, pushToast]
  );

  const addTopic = useCallback(
    async (
      input: { topicCode: string; name: string; category: string; sequenceNumber: number; status: TopicStatus },
      assignBatchIds: string[] = []
    ) => {
      if (!isAdmin) throw new Error('Only administrators can manage master aptitude topics.');
      const nameClean = clamp(input.name, 180);
      if (!nameClean || nameClean === '[INSERT EXACT APTITUDE TOPICS FROM EXCEL SHEET HERE]') {
        throw new Error('Please enter a valid aptitude topic name.');
      }
      if (topics.some((t) => t.name.toLowerCase() === nameClean.toLowerCase())) {
        throw new Error(`Topic "${nameClean}" already exists.`);
      }

      const id = generateSafeId('topic');
      const nowIso = new Date().toISOString();
      const seq = Number.isFinite(input.sequenceNumber) && input.sequenceNumber >= 1 ? Math.floor(input.sequenceNumber) : topics.length + 1;
      const record: Topic = {
        id,
        topicCode: clamp(input.topicCode || `TOP-${String(seq).padStart(3, '0')}`, 32),
        name: nameClean,
        category: clamp(input.category, 80),
        sequenceNumber: seq,
        status: input.status,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (storageMode === 'local') {
        setTopics((prev) => {
          const next = [...prev, record].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
          persistLocal({ topics: next });
          return next;
        });
      } else {
        try {
          await setDoc(doc(db, 'topics', id), {
            ...record,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `topics/${id}`);
        }
      }

      await recordActivity('TOPIC_ADDED', `Added master topic #${record.sequenceNumber}: ${record.name}`);
      if (assignBatchIds.length > 0) {
        await assignTopicsToBatches([id], assignBatchIds);
      } else {
        pushToast('success', 'Topic Added', `"${record.name}" added to master list.`);
      }
      return record;
    },
    [isAdmin, topics, storageMode, persistLocal, recordActivity, assignTopicsToBatches, pushToast]
  );

  const bulkAddTopics = useCallback(
    async (
      items: { name: string; category?: string; sequenceNumber?: number; status?: TopicStatus }[],
      assignBatchIds: string[] = []
    ): Promise<number> => {
      if (!isAdmin) throw new Error('Only administrators can add master aptitude topics.');
      const existingNames = new Set(topics.map((t) => t.name.toLowerCase()));
      let maxSeq = topics.reduce((m, t) => Math.max(m, t.sequenceNumber), 0);
      const nowIso = new Date().toISOString();
      const toCreate: Topic[] = [];

      for (const item of items) {
        const nameClean = clamp(item.name, 180);
        if (!nameClean || nameClean === '[INSERT EXACT APTITUDE TOPICS FROM EXCEL SHEET HERE]') continue;
        if (existingNames.has(nameClean.toLowerCase())) continue;
        existingNames.add(nameClean.toLowerCase());
        maxSeq += 1;
        const seq = item.sequenceNumber && item.sequenceNumber >= 1 ? Math.floor(item.sequenceNumber) : maxSeq;
        toCreate.push({
          id: generateSafeId('topic'),
          topicCode: `TOP-${String(seq).padStart(3, '0')}`,
          name: nameClean,
          category: clamp(item.category ?? '', 80),
          sequenceNumber: seq,
          status: item.status ?? 'Active',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (toCreate.length === 0) {
        pushToast('info', 'No New Topics', 'All provided topics already exist in the master list.');
        return 0;
      }

      if (storageMode === 'local') {
        setTopics((prev) => {
          const next = [...prev, ...toCreate].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
          persistLocal({ topics: next });
          return next;
        });
      } else {
        for (let i = 0; i < toCreate.length; i += 400) {
          const chunk = toCreate.slice(i, i + 400);
          const wb = writeBatch(db);
          for (const rec of chunk) {
            wb.set(doc(db, 'topics', rec.id), {
              ...rec,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          try {
            await wb.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, 'topics');
          }
        }
      }

      await recordActivity('TOPIC_ADDED', `Bulk added ${toCreate.length} master aptitude topic(s).`);
      if (assignBatchIds.length > 0) {
        await assignTopicsToBatches(
          toCreate.filter((t) => t.status === 'Active').map((t) => t.id),
          assignBatchIds
        );
      }
      pushToast('success', 'Topics Imported', `Added ${toCreate.length} new topic(s) in exact sequence.`);
      return toCreate.length;
    },
    [isAdmin, topics, storageMode, persistLocal, recordActivity, assignTopicsToBatches, pushToast]
  );

  const updateTopic = useCallback(
    async (
      id: string,
      input: { topicCode: string; name: string; category: string; sequenceNumber: number; status: TopicStatus }
    ) => {
      if (!isAdmin) throw new Error('Only administrators can update topics.');
      const clean = {
        topicCode: clamp(input.topicCode, 32),
        name: clamp(input.name, 180),
        category: clamp(input.category, 80),
        sequenceNumber: Math.max(1, Math.floor(input.sequenceNumber)),
        status: input.status,
      };

      if (storageMode === 'local') {
        setTopics((prev) => {
          const next = prev
            .map((t) => (t.id === id ? { ...t, ...clean, updatedAt: new Date().toISOString() } : t))
            .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
          persistLocal({ topics: next });
          return next;
        });
      } else {
        try {
          await updateDoc(doc(db, 'topics', id), {
            ...clean,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `topics/${id}`);
        }
      }

      await recordActivity('TOPIC_UPDATED', `Updated topic "${clean.name}" (Status: ${clean.status})`);
      pushToast('success', 'Topic Updated', `"${clean.name}" saved.`);
    },
    [isAdmin, storageMode, persistLocal, recordActivity, pushToast]
  );

  const reorderTopics = useCallback(
    async (orderedIds: string[]) => {
      if (!isAdmin) throw new Error('Only administrators can reorder topics.');
      const seqMap = new Map<string, number>();
      orderedIds.forEach((id, idx) => seqMap.set(id, idx + 1));

      if (storageMode === 'local') {
        setTopics((prev) => {
          const next = prev
            .map((t) =>
              seqMap.has(t.id)
                ? { ...t, sequenceNumber: seqMap.get(t.id)!, updatedAt: new Date().toISOString() }
                : t
            )
            .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
          persistLocal({ topics: next });
          return next;
        });
      } else {
        const wb = writeBatch(db);
        for (const [id, seq] of seqMap.entries()) {
          wb.update(doc(db, 'topics', id), { sequenceNumber: seq, updatedAt: serverTimestamp() });
        }
        try {
          await wb.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, 'topics');
        }
      }

      await recordActivity('TOPIC_UPDATED', 'Updated master aptitude topic sequence order.');
      pushToast('success', 'Sequence Updated', 'Topic order saved.');
    },
    [isAdmin, storageMode, persistLocal, recordActivity, pushToast]
  );

  // ---------------------------------------------------------------------------
  // CRUD: Batches (Auto-assigns all active topics on create!)
  // ---------------------------------------------------------------------------
  const addBatch = useCallback(
    async (input: {
      batchCode: string;
      name: string;
      trainingCentreId: string;
      trainerId: string;
      startDate: string;
      endDate: string;
      status: BatchStatus;
    }) => {
      if (!isAdmin && !globalSettings.allowTrainerBatchCreation) {
        throw new Error('Batch creation by trainers is currently disabled by the administrator.');
      }
      const trainer = trainers.find((t) => t.id === input.trainerId);
      if (!trainer) throw new Error('Please select a valid assigned trainer.');
      if (!isAdmin && linkedTrainer && trainer.id !== linkedTrainer.id) {
        throw new Error('Trainers can only create batches assigned to themselves.');
      }

      const codeClean = clamp(input.batchCode, 48);
      if (batches.some((b) => b.batchCode.toLowerCase() === codeClean.toLowerCase())) {
        throw new Error(`Batch ID "${codeClean}" already exists.`);
      }

      const id = generateSafeId('batch');
      const nowIso = new Date().toISOString();
      const actorUid = storageMode === 'local' ? (isAdmin ? 'local-admin' : `local-${trainer.id}`) : (firebaseUser?.uid ?? 'unknown');
      const actorName = clamp(linkedTrainer?.name || userProfile?.displayName || trainer.name, 120);

      const batchRecord: Batch = {
        id,
        batchCode: codeClean,
        name: clamp(input.name, 120),
        trainingCentreId: input.trainingCentreId,
        trainerId: trainer.id,
        trainerName: clamp(trainer.name, 120),
        trainerEmail: clamp(trainer.email.toLowerCase(), 200),
        startDate: clamp(input.startDate, 10),
        endDate: clamp(input.endDate, 10),
        status: input.status,
        createdByUid: actorUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const activeTopics = topics.filter((t) => t.status === 'Active');
      const initialCompletions: TopicCompletion[] = activeTopics.map((topic) => ({
        id: `${id}__${topic.id}`,
        topicId: topic.id,
        batchId: id,
        trainerId: trainer.id,
        trainerEmail: batchRecord.trainerEmail,
        trainingCentreId: batchRecord.trainingCentreId,
        status: 'Not Started',
        completionDate: '',
        updatedBy: actorName,
        updatedByUid: actorUid,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      if (storageMode === 'local') {
        setBatches((prev) => {
          const next = [batchRecord, ...prev];
          persistLocal({ batches: next });
          return next;
        });
        if (initialCompletions.length > 0) {
          setCompletions((prev) => {
            const next = [...prev, ...initialCompletions];
            persistLocal({ completions: next });
            return next;
          });
        }
      } else {
        // Create batch document first, then commit initial topic completions in chunks
        try {
          await setDoc(doc(db, 'batches', id), {
            ...batchRecord,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `batches/${id}`);
        }

        for (let i = 0; i < initialCompletions.length; i += SAFE_RULES_BATCH_SIZE) {
          const chunk = initialCompletions.slice(i, i + SAFE_RULES_BATCH_SIZE);
          const wb = writeBatch(db);
          for (const rec of chunk) {
            wb.set(doc(db, 'topicCompletions', rec.id), {
              ...rec,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          try {
            await wb.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, 'topicCompletions');
          }
        }
      }

      await recordActivity(
        'BATCH_CREATED',
        `Created batch "${batchRecord.name}" (${batchRecord.batchCode}) with ${initialCompletions.length} assigned topic(s).`,
        batchRecord.trainingCentreId
      );
      pushToast(
        'success',
        'Batch Created',
        `${batchRecord.name} created with ${initialCompletions.length} active aptitude topic(s).`
      );
      return batchRecord;
    },
    [
      isAdmin,
      globalSettings.allowTrainerBatchCreation,
      trainers,
      linkedTrainer,
      batches,
      topics,
      storageMode,
      firebaseUser,
      userProfile,
      persistLocal,
      recordActivity,
      pushToast,
    ]
  );

  const updateBatch = useCallback(
    async (
      id: string,
      input: {
        batchCode: string;
        name: string;
        trainingCentreId: string;
        trainerId: string;
        startDate: string;
        endDate: string;
        status: BatchStatus;
      }
    ) => {
      const existingBatch = batches.find((b) => b.id === id);
      if (!existingBatch) throw new Error('Batch not found.');
      const trainer = trainers.find((t) => t.id === input.trainerId) ?? {
        id: existingBatch.trainerId,
        name: existingBatch.trainerName,
        email: existingBatch.trainerEmail,
      };

      const adminPayload = {
        batchCode: clamp(input.batchCode, 48),
        name: clamp(input.name, 120),
        trainingCentreId: input.trainingCentreId,
        trainerId: trainer.id,
        trainerName: clamp(trainer.name, 120),
        trainerEmail: clamp(trainer.email.toLowerCase(), 200),
        startDate: clamp(input.startDate, 10),
        endDate: clamp(input.endDate, 10),
        status: input.status,
      };

      const trainerPayload = {
        name: clamp(input.name, 120),
        startDate: clamp(input.startDate, 10),
        endDate: clamp(input.endDate, 10),
        status: input.status,
      };

      if (storageMode === 'local') {
        setBatches((prev) => {
          const next = prev.map((b) =>
            b.id === id ? { ...b, ...(isAdmin ? adminPayload : trainerPayload), updatedAt: new Date().toISOString() } : b
          );
          persistLocal({ batches: next });
          return next;
        });
      } else {
        try {
          await updateDoc(doc(db, 'batches', id), {
            ...(isAdmin ? adminPayload : trainerPayload),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `batches/${id}`);
        }
      }

      await recordActivity(
        'BATCH_UPDATED',
        `Updated batch "${adminPayload.name}" (${adminPayload.batchCode}) — Status: ${adminPayload.status}`,
        adminPayload.trainingCentreId
      );
      pushToast('success', 'Batch Updated', `${adminPayload.name} saved.`);
    },
    [batches, trainers, isAdmin, storageMode, persistLocal, recordActivity, pushToast]
  );

  const deleteBatch = useCallback(
    async (id: string) => {
      if (!isAdmin) throw new Error('Only administrators can delete batches.');
      const target = batches.find((b) => b.id === id);
      if (!target) return;

      const batchCompletions = completions.filter((c) => c.batchId === id);

      if (storageMode === 'local') {
        setBatches((prev) => {
          const next = prev.filter((b) => b.id !== id);
          persistLocal({ batches: next });
          return next;
        });
        setCompletions((prev) => {
          const next = prev.filter((c) => c.batchId !== id);
          persistLocal({ completions: next });
          return next;
        });
      } else {
        for (let i = 0; i < batchCompletions.length; i += 400) {
          const chunk = batchCompletions.slice(i, i + 400);
          const wb = writeBatch(db);
          for (const rec of chunk) {
            wb.delete(doc(db, 'topicCompletions', rec.id));
          }
          try {
            await wb.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, 'topicCompletions');
          }
        }
        try {
          await deleteDoc(doc(db, 'batches', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `batches/${id}`);
        }
      }

      await recordActivity('BATCH_DELETED', `Deleted batch "${target.name}" (${target.batchCode}).`, target.trainingCentreId);
      pushToast('success', 'Batch Deleted', `${target.name} and its topic assignments were removed.`);
    },
    [isAdmin, batches, completions, storageMode, persistLocal, recordActivity, pushToast]
  );

  // ---------------------------------------------------------------------------
  // CRUD: Topic Completions
  // ---------------------------------------------------------------------------
  const upsertCompletion = useCallback(
    async (input: {
      batchId: string;
      topicId: string;
      status: CompletionStatus;
      completionDate: string;
    }) => {
      const batch = visibleBatches.find((b) => b.id === input.batchId);
      const topic = topics.find((t) => t.id === input.topicId);
      if (!batch || !topic) throw new Error('Selected batch or topic was not found.');
      if (!isAdmin && batch.status === 'Archived') {
        throw new Error('Archived batch records can only be modified by an administrator.');
      }

      let resolvedDate = clamp(input.completionDate, 10);
      if (input.status === 'Completed' && !resolvedDate) {
        resolvedDate = getTodayIST();
      }
      if (input.status !== 'Completed') {
        resolvedDate = '';
      }
      if (resolvedDate && isFutureDateIST(resolvedDate)) {
        throw new Error('Future completion dates are not allowed (IST).');
      }

      const recordId = `${batch.id}__${topic.id}`;
      const existing = completions.find((c) => c.id === recordId);
      const actorName = clamp(linkedTrainer?.name || userSettings.trainerName || userProfile?.displayName || batch.trainerName, 120);
      const actorUid = storageMode === 'local' ? (isAdmin ? 'local-admin' : `local-${batch.trainerId}`) : (firebaseUser?.uid ?? 'unknown');
      const nowIso = new Date().toISOString();

      if (storageMode === 'local') {
        if (existing) {
          setCompletions((prev) => {
            const next = prev.map((c) =>
              c.id === recordId
                ? {
                    ...c,
                    status: input.status,
                    completionDate: resolvedDate,
                    updatedBy: actorName,
                    updatedByUid: actorUid,
                    updatedAt: nowIso,
                  }
                : c
            );
            persistLocal({ completions: next });
            return next;
          });
        } else {
          const newRec: TopicCompletion = {
            id: recordId,
            topicId: topic.id,
            batchId: batch.id,
            trainerId: batch.trainerId,
            trainerEmail: batch.trainerEmail,
            trainingCentreId: batch.trainingCentreId,
            status: input.status,
            completionDate: resolvedDate,
            updatedBy: actorName,
            updatedByUid: actorUid,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          setCompletions((prev) => {
            const next = [...prev, newRec];
            persistLocal({ completions: next });
            return next;
          });
        }
      } else {
        const ref = doc(db, 'topicCompletions', recordId);
        if (existing) {
          try {
            await updateDoc(ref, {
              status: input.status,
              completionDate: resolvedDate,
              updatedBy: actorName,
              updatedByUid: actorUid,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `topicCompletions/${recordId}`);
          }
        } else {
          try {
            await setDoc(ref, {
              id: recordId,
              topicId: topic.id,
              batchId: batch.id,
              trainerId: batch.trainerId,
              trainerEmail: batch.trainerEmail,
              trainingCentreId: batch.trainingCentreId,
              status: input.status,
              completionDate: resolvedDate,
              updatedBy: actorName,
              updatedByUid: actorUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `topicCompletions/${recordId}`);
          }
        }
      }

      const actionType: ActivityActionType =
        input.status === 'Completed' && existing?.status !== 'Completed'
          ? 'TOPIC_COMPLETED'
          : existing?.completionDate !== resolvedDate && resolvedDate
            ? 'DATE_UPDATED'
            : 'STATUS_UPDATED';

      await recordActivity(
        actionType,
        `${topic.name} (${batch.name}): ${input.status}${resolvedDate ? ` on ${resolvedDate}` : ''}`,
        batch.trainingCentreId
      );
      pushToast('success', 'Topic Record Saved', `${topic.name} marked as ${input.status}.`);
    },
    [
      visibleBatches,
      topics,
      isAdmin,
      completions,
      linkedTrainer,
      userSettings.trainerName,
      userProfile,
      storageMode,
      firebaseUser,
      persistLocal,
      recordActivity,
      pushToast,
    ]
  );

  const bulkUpdateCompletions = useCallback(
    async (input: {
      batchId: string;
      topicIds: string[];
      status: CompletionStatus;
      completionDate: string;
    }): Promise<number> => {
      const batch = visibleBatches.find((b) => b.id === input.batchId);
      if (!batch) throw new Error('Selected batch not found.');
      if (!isAdmin && batch.status === 'Archived') {
        throw new Error('Archived batch records can only be modified by an administrator.');
      }
      if (input.topicIds.length === 0) return 0;

      let resolvedDate = clamp(input.completionDate, 10);
      if (input.status === 'Completed' && !resolvedDate) {
        resolvedDate = getTodayIST();
      }
      if (input.status !== 'Completed') {
        resolvedDate = '';
      }
      if (resolvedDate && isFutureDateIST(resolvedDate)) {
        throw new Error('Future completion dates are not allowed (IST).');
      }

      const actorName = clamp(linkedTrainer?.name || userSettings.trainerName || userProfile?.displayName || batch.trainerName, 120);
      const actorUid = storageMode === 'local' ? (isAdmin ? 'local-admin' : `local-${batch.trainerId}`) : (firebaseUser?.uid ?? 'unknown');
      const nowIso = new Date().toISOString();
      const existingMap = new Map(completions.map((c) => [c.id, c]));

      if (storageMode === 'local') {
        const updatedMap = new Map(existingMap);
        for (const topicId of input.topicIds) {
          const recordId = `${batch.id}__${topicId}`;
          const prevRec = updatedMap.get(recordId);
          if (prevRec) {
            updatedMap.set(recordId, {
              ...prevRec,
              status: input.status,
              completionDate: resolvedDate,
              updatedBy: actorName,
              updatedByUid: actorUid,
              updatedAt: nowIso,
            });
          } else {
            updatedMap.set(recordId, {
              id: recordId,
              topicId,
              batchId: batch.id,
              trainerId: batch.trainerId,
              trainerEmail: batch.trainerEmail,
              trainingCentreId: batch.trainingCentreId,
              status: input.status,
              completionDate: resolvedDate,
              updatedBy: actorName,
              updatedByUid: actorUid,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
        const next = Array.from(updatedMap.values());
        setCompletions(next);
        persistLocal({ completions: next });
      } else {
        for (let i = 0; i < input.topicIds.length; i += SAFE_RULES_BATCH_SIZE) {
          const chunk = input.topicIds.slice(i, i + SAFE_RULES_BATCH_SIZE);
          const wb = writeBatch(db);
          for (const topicId of chunk) {
            const recordId = `${batch.id}__${topicId}`;
            const ref = doc(db, 'topicCompletions', recordId);
            if (existingMap.has(recordId)) {
              wb.update(ref, {
                status: input.status,
                completionDate: resolvedDate,
                updatedBy: actorName,
                updatedByUid: actorUid,
                updatedAt: serverTimestamp(),
              });
            } else {
              wb.set(ref, {
                id: recordId,
                topicId,
                batchId: batch.id,
                trainerId: batch.trainerId,
                trainerEmail: batch.trainerEmail,
                trainingCentreId: batch.trainingCentreId,
                status: input.status,
                completionDate: resolvedDate,
                updatedBy: actorName,
                updatedByUid: actorUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }
          try {
            await wb.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, 'topicCompletions');
          }
        }
      }

      await recordActivity(
        input.status === 'Completed' ? 'TOPIC_COMPLETED' : 'STATUS_UPDATED',
        `Bulk updated ${input.topicIds.length} topic(s) in ${batch.name} to ${input.status}${resolvedDate ? ` (${resolvedDate})` : ''}.`,
        batch.trainingCentreId
      );
      pushToast('success', 'Bulk Update Complete', `Updated ${input.topicIds.length} topic(s) in ${batch.name}.`);
      return input.topicIds.length;
    },
    [
      visibleBatches,
      isAdmin,
      linkedTrainer,
      userSettings.trainerName,
      userProfile,
      storageMode,
      firebaseUser,
      completions,
      persistLocal,
      recordActivity,
      pushToast,
    ]
  );

  const deleteCompletion = useCallback(
    async (recordId: string) => {
      if (!isAdmin) throw new Error('Only administrators can delete topic assignment records.');
      const target = completions.find((c) => c.id === recordId);
      if (!target) return;

      if (storageMode === 'local') {
        setCompletions((prev) => {
          const next = prev.filter((c) => c.id !== recordId);
          persistLocal({ completions: next });
          return next;
        });
      } else {
        try {
          await deleteDoc(doc(db, 'topicCompletions', recordId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `topicCompletions/${recordId}`);
        }
      }

      const topicName = topics.find((t) => t.id === target.topicId)?.name ?? target.topicId;
      const batchName = batches.find((b) => b.id === target.batchId)?.name ?? target.batchId;
      await recordActivity('RECORD_DELETED', `Removed topic assignment "${topicName}" from ${batchName}.`, target.trainingCentreId);
      pushToast('success', 'Record Deleted', `Removed ${topicName} from ${batchName}.`);
    },
    [isAdmin, completions, storageMode, persistLocal, topics, batches, recordActivity, pushToast]
  );

  // ---------------------------------------------------------------------------
  // Historical Excel Import (With explicit conflict handling)
  // ---------------------------------------------------------------------------
  const importHistoricalRecords = useCallback(
    async (
      records: {
        centreName: string;
        trainerName: string;
        batchName: string;
        batchCode: string;
        topicName: string;
        status: CompletionStatus;
        completionDate: string;
        overwriteConflict?: boolean;
      }[]
    ) => {
      let created = 0;
      let updated = 0;
      let skipped = 0;
      const errors: string[] = [];

      // Local mutable lookup maps so newly created entities during import are reused cleanly
      const centreByName = new Map(centres.map((c) => [c.name.toLowerCase(), c]));
      const trainerByName = new Map(trainers.map((t) => [t.name.toLowerCase(), t]));
      const batchByCode = new Map(batches.map((b) => [b.batchCode.toLowerCase(), b]));
      const batchByName = new Map(batches.map((b) => [b.name.toLowerCase(), b]));
      const topicByName = new Map(topics.map((t) => [t.name.toLowerCase(), t]));
      const completionById = new Map(completions.map((c) => [c.id, c]));

      for (let idx = 0; idx < records.length; idx++) {
        const row = records[idx];
        try {
          if (row.completionDate && isFutureDateIST(row.completionDate)) {
            errors.push(`Row ${idx + 1}: Future completion date "${row.completionDate}" rejected.`);
            skipped++;
            continue;
          }

          let centre = centreByName.get(row.centreName.trim().toLowerCase());
          if (!centre) {
            if (!isAdmin) {
              errors.push(`Row ${idx + 1}: Unknown training centre "${row.centreName}".`);
              skipped++;
              continue;
            }
            centre = await addCentre({
              centreCode: `CTR-${row.centreName.trim().slice(0, 3).toUpperCase()}${centreByName.size + 1}`,
              name: row.centreName.trim(),
              city: row.centreName.trim(),
              status: 'Active',
            });
            centreByName.set(centre.name.toLowerCase(), centre);
          }

          const trainer = trainerByName.get(row.trainerName.trim().toLowerCase()) ?? trainers[0];
          if (!trainer) {
            errors.push(`Row ${idx + 1}: No trainer configured.`);
            skipped++;
            continue;
          }

          let topic = topicByName.get(row.topicName.trim().toLowerCase());
          if (!topic) {
            if (!isAdmin) {
              errors.push(`Row ${idx + 1}: Unknown aptitude topic "${row.topicName}".`);
              skipped++;
              continue;
            }
            topic = await addTopic({
              topicCode: `TOP-${String(topicByName.size + 1).padStart(3, '0')}`,
              name: row.topicName.trim(),
              category: '',
              sequenceNumber: topicByName.size + 1,
              status: 'Active',
            });
            topicByName.set(topic.name.toLowerCase(), topic);
          }

          let batch =
            (row.batchCode && batchByCode.get(row.batchCode.trim().toLowerCase())) ||
            batchByName.get(row.batchName.trim().toLowerCase());

          if (!batch) {
            batch = await addBatch({
              batchCode: row.batchCode.trim() || `BAT-${String(batchByCode.size + 1).padStart(3, '0')}`,
              name: row.batchName.trim(),
              trainingCentreId: centre.id,
              trainerId: trainer.id,
              startDate: '',
              endDate: '',
              status: 'Active',
            });
            batchByCode.set(batch.batchCode.toLowerCase(), batch);
            batchByName.set(batch.name.toLowerCase(), batch);
          }

          const recordId = `${batch.id}__${topic.id}`;
          const existingRec = completionById.get(recordId);
          const resolvedDate =
            row.status === 'Completed' ? row.completionDate || getTodayIST() : '';

          if (existingRec && !row.overwriteConflict) {
            skipped++;
            continue;
          }

          const actorName = clamp(linkedTrainer?.name || userProfile?.displayName || 'Administrator', 120);
          const actorUid = storageMode === 'local' ? 'local-admin' : (firebaseUser?.uid ?? 'admin');
          const nowIso = new Date().toISOString();

          if (storageMode === 'local') {
            const nextRec: TopicCompletion = existingRec
              ? {
                  ...existingRec,
                  status: row.status,
                  completionDate: resolvedDate,
                  updatedBy: actorName,
                  updatedByUid: actorUid,
                  updatedAt: nowIso,
                }
              : {
                  id: recordId,
                  topicId: topic.id,
                  batchId: batch.id,
                  trainerId: batch.trainerId,
                  trainerEmail: batch.trainerEmail,
                  trainingCentreId: batch.trainingCentreId,
                  status: row.status,
                  completionDate: resolvedDate,
                  updatedBy: actorName,
                  updatedByUid: actorUid,
                  createdAt: nowIso,
                  updatedAt: nowIso,
                };
            completionById.set(recordId, nextRec);
            setCompletions(Array.from(completionById.values()));
            persistLocal({ completions: Array.from(completionById.values()) });
          } else {
            const ref = doc(db, 'topicCompletions', recordId);
            if (existingRec) {
              await updateDoc(ref, {
                status: row.status,
                completionDate: resolvedDate,
                updatedBy: actorName,
                updatedByUid: actorUid,
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(ref, {
                id: recordId,
                topicId: topic.id,
                batchId: batch.id,
                trainerId: batch.trainerId,
                trainerEmail: batch.trainerEmail,
                trainingCentreId: batch.trainingCentreId,
                status: row.status,
                completionDate: resolvedDate,
                updatedBy: actorName,
                updatedByUid: actorUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            completionById.set(recordId, {
              id: recordId,
              topicId: topic.id,
              batchId: batch.id,
              trainerId: batch.trainerId,
              trainerEmail: batch.trainerEmail,
              trainingCentreId: batch.trainingCentreId,
              status: row.status,
              completionDate: resolvedDate,
              updatedBy: actorName,
              updatedByUid: actorUid,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }

          if (existingRec) updated++;
          else created++;
        } catch (err) {
          errors.push(`Row ${idx + 1}: ${err instanceof Error ? err.message : 'Import failed'}`);
          skipped++;
        }
      }

      await recordActivity(
        'EXCEL_IMPORTED',
        `Imported Excel records: ${created} created, ${updated} updated, ${skipped} skipped.`
      );
      pushToast('success', 'Excel Import Finished', `${created} created, ${updated} updated, ${skipped} skipped.`);
      return { created, updated, skipped, errors };
    },
    [
      centres,
      trainers,
      batches,
      topics,
      completions,
      isAdmin,
      addCentre,
      addTopic,
      addBatch,
      linkedTrainer,
      userProfile,
      storageMode,
      firebaseUser,
      persistLocal,
      recordActivity,
      pushToast,
    ]
  );

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  const saveGlobalSettings = useCallback(
    async (input: { appTitle: string; defaultTrainingCentreId: string; allowTrainerBatchCreation: boolean }) => {
      if (!isAdmin) throw new Error('Only administrators can update global application settings.');
      const actorUid = storageMode === 'local' ? 'local-admin' : (firebaseUser?.uid ?? 'admin');
      const clean: GlobalSettings = {
        appTitle: clamp(input.appTitle || 'Aptitude Topic Tracker', 100),
        defaultTrainingCentreId: input.defaultTrainingCentreId || 'centre-hyd',
        allowTrainerBatchCreation: Boolean(input.allowTrainerBatchCreation),
        updatedByUid: actorUid,
        updatedAt: new Date().toISOString(),
      };

      if (storageMode === 'local') {
        setGlobalSettings(clean);
        persistLocal({ globalSettings: clean });
      } else {
        try {
          await setDoc(doc(db, 'appSettings', 'global'), {
            ...clean,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'appSettings/global');
        }
      }

      pushToast('success', 'Application Settings Saved', `Title set to "${clean.appTitle}".`);
    },
    [isAdmin, storageMode, firebaseUser, persistLocal, pushToast]
  );

  const saveUserSettings = useCallback(
    async (input: Partial<UserSettings>) => {
      const uid = firebaseUser?.uid ?? '';
      const resolvedPerPage =
        typeof input.recordsPerPage === 'number'
          ? Math.min(100, Math.max(10, Math.round(input.recordsPerPage)))
          : userSettings.recordsPerPage ?? 25;
      const next: UserSettings = {
        ...userSettings,
        ...input,
        uid: uid || userSettings.uid || 'user',
        trainerName: clamp(input.trainerName ?? userSettings.trainerName, 120),
        defaultTrainingCentreId: clamp(input.defaultTrainingCentreId ?? userSettings.defaultTrainingCentreId, 128),
        recordsPerPage: resolvedPerPage,
        updatedAt: new Date().toISOString(),
      };

      setUserSettings(next);

      if (uid) {
        try {
          await setDoc(doc(db, 'userSettings', uid), {
            ...next,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `userSettings/${uid}`);
        }
      }

      pushToast('success', 'Preferences Saved', 'Your workspace preferences have been updated.');
    },
    [firebaseUser, userSettings, pushToast]
  );

  const toggleTheme = useCallback(() => {
    const nextTheme = userSettings.theme === 'dark' ? 'light' : 'dark';
    void saveUserSettings({ theme: nextTheme });
  }, [userSettings.theme, saveUserSettings]);

  const value: TrackerContextValue = {
    authReady,
    storageMode,
    firebaseUser,
    userProfile,
    currentRole,
    isAdmin,
    isAuthenticated,
    linkedTrainer,
    loadingData,
    authError,
    signInWithGoogle,
    logout,
    centres,
    trainers,
    batches: visibleBatches,
    topics,
    completions: visibleCompletions,
    activityLogs,
    admins,
    workspaceUsers,
    grantAdminRole,
    revokeAdminRole,
    globalSettings,
    userSettings,
    getCentreById,
    getTrainerById,
    getBatchById,
    getTopicById,
    addCentre,
    updateCentre,
    updateTrainer,
    addTopic,
    bulkAddTopics,
    updateTopic,
    reorderTopics,
    assignTopicsToBatches,
    addBatch,
    updateBatch,
    deleteBatch,
    upsertCompletion,
    bulkUpdateCompletions,
    deleteCompletion,
    importHistoricalRecords,
    saveGlobalSettings,
    saveUserSettings,
    toggleTheme,
    toasts,
    pushToast,
    dismissToast,
  };

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
}

export function useTracker(): TrackerContextValue {
  const ctx = useContext(TrackerContext);
  if (!ctx) {
    throw new Error('useTracker must be used inside TrackerProvider');
  }
  return ctx;
}
