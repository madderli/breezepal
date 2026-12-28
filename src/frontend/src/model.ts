/** UI-facing API contracts. Business identities and states are owned by the backend. */
export const statusLabels = {
  pending: "待执行", running: "执行中", review: "待确认", paused: "已暂停",
  failed: "失败", completed: "已完成", closed: "已关闭",
} as const;
export type Status = keyof typeof statusLabels;
export const planIntervals = { daily: "每天", weekdays: "工作日", weekly: "每周", monthly: "每月" };
export type Step = {
  id: string;
  name: string;
  skill: string;
  status: Status;
  detail: string;
  review: boolean;
};
export type Attachment = { id: string; name: string; size: number };
export type Actor = {
  id: string;
  name: string;
  kind: "human" | "agent" | "system";
};
export type RunSummary = {
  id: string;
  status: Status;
  startedAt: string;
  finishedAt?: string;
};
export type Activity = {
  id: string;
  at: string;
  action: string;
  actor: Actor;
  runId?: string;
  artifactId?: string;
  artifactRevision?: string;
};
export type ConversationOperation = {
  id: string;
  context: string;
  status: "queued" | "running" | "completed" | "failed";
  message?: string;
};
export type TaskLink = { taskId: string; direction: "predecessor" | "successor" | "parallel" };

export type TaskOutputSetting = {
  stepId: string;
  outputId: string;
  deliverable: boolean;
  directory: string;
};

export const taskPriorities = ["urgent", "high", "medium", "low"] as const;
export type TaskPriority = (typeof taskPriorities)[number];
export const priorityLabels: Record<TaskPriority, string> = {
  urgent: "紧急", high: "高", medium: "中", low: "低",
};
export function taskPriorityOrder(left: Task, right: Task) {
  return taskPriorities.indexOf(left.priority ?? "medium") - taskPriorities.indexOf(right.priority ?? "medium") ||
    (right.createdAt ?? "").localeCompare(left.createdAt ?? "");
}

export type Task = {
  planType?: "manual" | "scheduled" | "recurring";
  planAt?: string;
  planInterval?: keyof typeof planIntervals | "";
  statusReason?: string;
  awaitingStepReview?: boolean;
  expectedDeliveryAt?: string;
  priority?: TaskPriority;
  outputSettings?: TaskOutputSetting[];
  skill?: string;
  executionType?: "workflow" | "skill" | "";
  reviewSteps?: string[];
  relationships?: TaskLink[];
  blockedBy?: string[];
  products?: string[];
  projects?: string[];
  createdAt?: string;
  outputDirectory?: string;
  configPath?: string;
  configurationIssue?: string;
  taskType?: string;
  analysisStrategy?: string;
  reviewMode?: string;
  testCasesPath?: string;
  runId?: string;
  runs?: RunSummary[];
  owner?: Actor;
  activities?: Activity[];
  id: string;
  title: string;
  workspace: string;
  group: string;
  main: boolean;
  status: Status;
  steps: Step[];
  description: string;
  environment: string;
  version: string;
  locale: string;
  workflow: string;
  history: string[];
  revision: string;
  attachments?: Attachment[];
  closedAt?: string | null;
  allowedActions: string[];
};
export const needsTaskAttention = (task: Task) => !task.closedAt;
export type Workspace = {
  shortName?: string;
  knowledgeSourceIds?: string[];
  knowledgeSources?: { id: string; name: string }[];
  description?: string;
  products?: string[];
  projects?: string[];
  knowledgeDirectories?: string[];
  outputDirectory?: string;
  product?: string;
  project?: string;
  configPath?: string;
  id: string;
  name: string;
  subtitle: string;
  color: string;
  paused: boolean;
  knowledge: string;
  revision: string;
};
export type Workflow = {
  id: string;
  name: string;
  steps: { id: string; name: string }[];
};
export type ModelConnection = {
  id: string;
  name: string;
  capabilities: string[];
};
export type LoginRole = "tester" | "product";
type LoginRoleOption = { id: LoginRole; name: string };
export type Session = {
  needsInitialization?: boolean;
  entitlement?: {
    edition: "trial";
    features: string[];
    expiresAt: number | null;
  };
  authenticated: boolean;
  role?: LoginRole;
  roleName?: string;
  loginRoles?: LoginRoleOption[];
  availableRoles?: LoginRoleOption[];
  user?: { id: string; name: string };
  csrfToken?: string;
  capabilities: string[];
};
export type Board = {
  workspaces: Workspace[];
  tasks: Task[];
  workflows: Workflow[];
  models: ModelConnection[];
};
export type Artifact = {
  id: string;
  revision: string;
  subjectHash: string;
  title: string;
  content: string;
  sources: string[];
  reviewable: boolean;
};
export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  model?: string;
  createdAt?: string;
};
export const emptyBoard = (): Board => ({
  workspaces: [],
  tasks: [],
  workflows: [],
  models: [],
});
