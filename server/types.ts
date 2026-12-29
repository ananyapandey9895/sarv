import type { User } from './auth.ts'
export type Channel = 'web' | 'voice' | 'phone' | 'whatsapp'
export interface Loc { lat: number; lon: number; label: string }
export interface Contact { phone: string; name: string; source: string }
export interface Place { type: 'place'; name: string; category: string; address?: string; distanceKm?: number; phone?: string; website?: string; rating?: number; ratings?: number; hours?: string; mapsUrl: string; lat: number; lon: number; source: string }
export type Card =
  | Place
  | { type: 'link'; kind: 'property' | 'job' | 'web' | 'official'; title: string; url: string; site: string; snippet?: string; price?: string; priceNote?: string; image?: string; meta?: string; /** The only number on the page. */ phone?: string; source: string }
  | { type: 'compare'; id: string; goal: string }
  | { type: 'weather'; place: string; now: string; days: { date: string; min: number; max: number; rainMm: number; rainChance: number }[]; source: string }
  | { type: 'route'; from: string; to: string; km: number; minutes: number; mapsUrl: string; source: string }
  | { type: 'emi'; principal: number; rate: number; months: number; emi: number; interest: number; total: number }
  | { type: 'budget'; income: number; rows: { label: string; amount: number }[]; left: number }
  | { type: 'quiz'; topic: string; questions: { q: string; options: string[]; answer: number; why: string }[] }
  | { type: 'helpline'; name: string; phone: string; note: string; source: string }
  | { type: 'mandi'; rows: { market: string; commodity: string; variety: string; min: number; max: number; modal: number; date: string }[]; source: string }
  | { type: 'reminder'; id: string; text: string; due: string }
  | { type: 'action'; id: string; call: CallRequest }
  | { type: 'file'; id: string; name: string; cut: boolean }
  | { type: 'memory'; id: string; text: string }
export type CallMode = 'ai_task' | 'bridge' | 'transfer'
export interface CallRequest { mode: CallMode; to: string; name: string; purpose: string; share: string[]; source: string; language: string; /** The name the AI caller uses. */ caller?: string; questions?: string[]; record?: boolean }
export interface Conversation { id: string; user_id: string; agent_id: string; pinned: boolean; title: string; language: string; location: Loc | null; updated: string }
export interface ToolCtx { user: User; conv: Conversation; channel: Channel; agentId: string; language: string; userText: string; signal?: AbortSignal; live?: { callId: string; canTransfer: boolean }; depth: number }
export interface ToolResult { data: unknown; cards?: Card[]; contacts?: Contact[]; handoff?: string; spokenConfirm?: CallRequest & { id: string } }
