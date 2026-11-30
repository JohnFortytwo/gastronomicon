import type { KitchenNoticeKind, KitchenRole } from "@/types/database"

export type KitchenSummary = {
  id: string
  name: string
  description: string | null
  inviteCode: string
  role: KitchenRole
  consentAt: string | null
}

export type KitchenMember = {
  userId: string
  displayName: string
  isSelf: boolean
  role: KitchenRole
}

export type KitchenRequest = {
  id: string
  displayName: string
  createdAt: string
}

export type MyJoinRequest = {
  id: string
  householdId: string
  householdName: string
  createdAt: string
}

export type KitchenNotice = {
  id: string
  kind: KitchenNoticeKind
  householdName: string
  actorName: string | null
  createdAt: string
  readAt: string | null
}

export function isKitchenRole(value: string): value is KitchenRole {
  return value === "admin" || value === "member"
}

export function isNoticeKind(value: string): value is KitchenNoticeKind {
  return value === "join_requested" || value === "join_approved" || value === "join_rejected" || value === "removed"
}

export function noticeText(notice: KitchenNotice) {
  const kitchen = notice.householdName
  const actor = notice.actorName ?? "Někdo"
  if (notice.kind === "join_requested") return `${actor} se chce přidat do kuchyně ${kitchen}.`
  if (notice.kind === "join_approved") return `Kuchyně ${kitchen} vás přijala.`
  if (notice.kind === "join_rejected") return `Kuchyně ${kitchen} žádost odmítla.`
  return `Z kuchyně ${kitchen} jste byli odebráni.`
}
