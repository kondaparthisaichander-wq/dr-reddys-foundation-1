export type UserRole = 'admin' | 'trainer';

export type CentreStatus = 'Active' | 'Inactive';
export type TrainerStatus = 'Active' | 'Inactive';
export type BatchStatus = 'Active' | 'Completed' | 'Archived';
export type TopicStatus = 'Active' | 'Inactive';
export type CompletionStatus = 'Not Started' | 'In Progress' | 'Completed';
export type DateFormatOption = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'DD-MMM-YYYY';
export type DashboardViewOption = 'all' | 'centre' | 'my_batches';

export type NavSection =
  | 'dashboard'
  | 'tracker'
  | 'matrix'
  | 'batches'
  | 'topics'
  | 'centres'
  | 'trainers'
  | 'reports'
  | 'settings';

export type ActivityActionType =
  | 'TOPIC_COMPLETED'
  | 'DATE_UPDATED'
  | 'STATUS_UPDATED'
  | 'BATCH_CREATED'
  | 'BATCH_UPDATED'
  | 'BATCH_DELETED'
  | 'TOPIC_ADDED'
  | 'TOPIC_UPDATED'
  | 'TRAINER_ADDED'
  | 'TRAINER_UPDATED'
  | 'CENTRE_ADDED'
  | 'CENTRE_UPDATED'
  | 'EXCEL_IMPORTED'
  | 'RECORD_DELETED';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  trainerId: string;
  trainingCentreId: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAccount {
  uid: string;
  email: string;
  grantedByUid: string;
  createdAt: string;
}

export interface TrainingCentre {
  id: string;
  centreCode: string;
  name: string;
  city: string;
  status: CentreStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Trainer {
  id: string;
  trainerCode: string;
  name: string;
  trainingCentreId: string;
  trainingCentreIds: string[];
  email: string;
  status: TrainerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Batch {
  id: string;
  batchCode: string;
  name: string;
  trainingCentreId: string;
  trainerId: string;
  trainerName: string;
  trainerEmail: string;
  startDate: string; // YYYY-MM-DD or ''
  endDate: string; // YYYY-MM-DD or ''
  status: BatchStatus;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface Topic {
  id: string;
  topicCode: string;
  name: string;
  category: string;
  sequenceNumber: number;
  status: TopicStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TopicCompletion {
  id: string; // Deterministic `${batchId}__${topicId}`
  topicId: string;
  batchId: string;
  trainerId: string;
  trainerEmail: string;
  trainingCentreId: string;
  status: CompletionStatus;
  completionDate: string; // YYYY-MM-DD or ''
  updatedBy: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface GlobalSettings {
  appTitle: string;
  defaultTrainingCentreId: string;
  allowTrainerBatchCreation: boolean;
  updatedByUid: string;
  updatedAt: string;
}

export interface UserSettings {
  uid: string;
  trainerName: string;
  defaultTrainingCentreId: string;
  defaultDashboardView: DashboardViewOption;
  dateFormat: DateFormatOption;
  emailNotifications: boolean;
  completionAlerts: boolean;
  theme: 'light' | 'dark';
  recordsPerPage?: number;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  actionType: ActivityActionType;
  description: string;
  trainerName: string;
  trainingCentreId: string;
  trainingCentreName: string;
  actorUid: string;
  actorEmail: string;
  timestamp: string;
}

export interface ToastNotification {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export const TOPICS_PLACEHOLDER_TOKEN = '[INSERT EXACT APTITUDE TOPICS FROM EXCEL SHEET HERE]';

export const PRECONFIGURED_CENTRES: Omit<TrainingCentre, 'createdAt' | 'updatedAt'>[] = [
  { id: 'centre-hyd', centreCode: 'CTR-HYD', name: 'Hyderabad', city: 'Hyderabad', status: 'Active' },
  { id: 'centre-blr', centreCode: 'CTR-BLR', name: 'Bangalore', city: 'Bangalore', status: 'Active' },
  { id: 'centre-ind', centreCode: 'CTR-IND', name: 'Indore', city: 'Indore', status: 'Active' },
  { id: 'centre-chn', centreCode: 'CTR-CHN', name: 'Chennai', city: 'Chennai', status: 'Active' },
];

export const DEFAULT_SINGLE_TRAINER: Omit<Trainer, 'createdAt' | 'updatedAt'> = {
  id: 'trainer-sai-chander',
  trainerCode: 'TRN-001',
  name: 'Sai Chander',
  trainingCentreId: 'centre-hyd',
  trainingCentreIds: PRECONFIGURED_CENTRES.map((c) => c.id),
  email: 'saichander@drreddysfoundation.org',
  status: 'Active',
};

export function trainerCoversCentre(trainer: Trainer, centreId: string): boolean {
  if (!centreId || centreId === 'all') return true;
  if (Array.isArray(trainer.trainingCentreIds) && trainer.trainingCentreIds.length > 0) {
    return trainer.trainingCentreIds.includes(centreId);
  }
  return trainer.trainingCentreId === centreId;
}
