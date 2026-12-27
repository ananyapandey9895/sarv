export type Name = 'pehelwan' | 'dadi' | 'chalo' | 'thehrav'
export interface Look { shape: string; color: string; hat: string; eyes?: string; mouth?: string; extra?: string }
export const SIZE: number
export const OPTIONS: { shape: string[]; color: string[]; hat: string[] }
export const CAST: Record<Name, Look>
export function pose(mood: string, ms: number, still?: boolean): object
export function frame(look: Look, pose?: object): HTMLCanvasElement
