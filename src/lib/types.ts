// Database type definitions for TM Stats
// These mirror the Supabase schema exactly

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Views: { [_ in never]: never }
    Functions: { [_ in never]: never }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
    Tables: {
      users: {
        Row: {
          id: string
          email: string
          name: string | null
          handicap: number | null
          created_at: string
          subscription_status: 'free' | 'pro' | 'elite' | 'team'
          feedback_level: 'simple' | 'intermediate' | 'advanced'
          coach_persona: string
          sg_baseline: string | null
          stripe_customer_id: string | null
        }
        Insert: {
          id: string
          email: string
          name?: string | null
          handicap?: number | null
          created_at?: string
          subscription_status?: 'free' | 'pro' | 'elite' | 'team'
          feedback_level?: 'simple' | 'intermediate' | 'advanced'
          coach_persona?: string
          sg_baseline?: string | null
          stripe_customer_id?: string | null
        }
        Update: {
          name?: string | null
          handicap?: number | null
          subscription_status?: 'free' | 'pro' | 'elite' | 'team'
          feedback_level?: 'simple' | 'intermediate' | 'advanced'
          coach_persona?: string
          sg_baseline?: string | null
          stripe_customer_id?: string | null
        }
        Relationships: []
      }
      rounds: {
        Row: {
          id: string
          user_id: string
          date: string
          course_name: string
          holes: 9 | 18
          round_type: 'practice' | 'tournament' | 'competition'
          input_mode: 'quick' | 'full'
          par_total: number | null
          score_total: number | null
          notes: string | null
          notes_updated_at: string | null
          mood: 'tough' | 'average' | 'good' | 'great' | null
          conditions: string | null
          energy_level: 'fresh' | 'normal' | 'tired' | 'niggly' | null
          created_at: string
          // Scores came from qualifying or an uploaded result; stats still to add
          stats_pending?: boolean
          qualifier_id?: string | null
        }
        Insert: {
          id?: string
          user_id: string
          date: string
          course_name: string
          holes: 9 | 18
          round_type: 'practice' | 'tournament' | 'competition'
          input_mode?: 'quick' | 'full'
          par_total?: number | null
          score_total?: number | null
          notes?: string | null
          mood?: 'tough' | 'average' | 'good' | 'great' | null
          conditions?: string | null
          energy_level?: 'fresh' | 'normal' | 'tired' | 'niggly' | null
          created_at?: string
        }
        Update: {
          date?: string
          course_name?: string
          holes?: 9 | 18
          round_type?: 'practice' | 'tournament' | 'competition'
          par_total?: number | null
          score_total?: number | null
          notes?: string | null
          notes_updated_at?: string | null
          mood?: 'tough' | 'average' | 'good' | 'great' | null
          conditions?: string | null
          energy_level?: 'fresh' | 'normal' | 'tired' | 'niggly' | null
        }
        Relationships: [
          {
            foreignKeyName: "rounds_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      holes: {
        Row: {
          id: string
          round_id: string
          hole_number: number
          par: 3 | 4 | 5
          score: number
          fir: boolean | null
          gir: boolean | null
          putts: number | null
          up_and_down: boolean | null
          sand_save: boolean | null
          distance_to_pin_yards: number | null
          lie_type: string | null
          hole_note: string | null
          shots: Json | null
        }
        Insert: {
          id?: string
          round_id: string
          hole_number: number
          par: 3 | 4 | 5
          score: number
          fir?: boolean | null
          gir?: boolean | null
          putts?: number | null
          up_and_down?: boolean | null
          sand_save?: boolean | null
          distance_to_pin_yards?: number | null
          lie_type?: string | null
          hole_note?: string | null
          shots?: Json | null
        }
        Update: {
          par?: 3 | 4 | 5
          score?: number
          fir?: boolean | null
          gir?: boolean | null
          putts?: number | null
          up_and_down?: boolean | null
          sand_save?: boolean | null
          distance_to_pin_yards?: number | null
          lie_type?: string | null
          hole_note?: string | null
          shots?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "holes_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          }
        ]
      }
    }
  }
}

// Convenience types
export type UserRow = Database['public']['Tables']['users']['Row']
export type RoundRow = Database['public']['Tables']['rounds']['Row']
export type HoleRow = Database['public']['Tables']['holes']['Row']

export type RoundType = 'practice' | 'tournament' | 'competition'
export type InputMode = 'quick' | 'full'
export type SubscriptionStatus = 'free' | 'pro' | 'elite' | 'team'
export type MoodTag = 'tough' | 'average' | 'good' | 'great'
export type EnergyTag = 'fresh' | 'normal' | 'tired' | 'niggly'
export type ConditionTag = 'sunny' | 'windy' | 'rainy' | 'cold' | 'hot'

export type LieType = 'tee' | 'fairway' | 'rough' | 'bunker' | 'fringe' | 'green' | 'penalty'

export type LieQuality = 'good' | 'awkward' | 'severe'

export interface ShotMiss {
  x: -1 | 0 | 1
  y: -1 | 0 | 1
}

export interface ShotEntry {
  shotNumber: number
  distanceToPin: number
  lieType: LieType
  lieQuality?: LieQuality
  // Mental process tracking (optional, chosen at round setup): true = golfer fully
  // committed to their pre-shot process on this shot, regardless of the result.
  process?: boolean
  // Elite advanced tracking (optional): where the ball finished compared with
  // where the shot BEFORE this row was aimed. Stored on the row the ball ended
  // up at, so "shot 2: fairway, 150y, miss x:1" means the drive finished right.
  //   x: -1 left, 0 on line, 1 right      y: -1 short, 0 pin high, 1 long
  // Drives only use x. Rows without it simply have no miss recorded.
  miss?: ShotMiss
  // Entry-screen only, never saved: voice entry heard this shot but not its
  // distance. The golfer fills it in on the hole screen before the hole can be completed.
  needsDistance?: boolean
}

export interface SetupData {
  date: string
  courseName: string
  holes: 9 | 18
  roundType: RoundType
  inputMode: InputMode
  parsPrefill?: (3 | 4 | 5)[]
  trackProcess?: boolean
  // Voice entry: the golfer talks through the round and checks the result.
  voice?: boolean
  // Scan entry: the golfer photographs their card; par, yardages and scores are read and checked.
  scan?: boolean
  // The pars, yardages and scores came from a scanned card the golfer checked.
  // The yardages then go to the course library with the round.
  fromCard?: boolean
  // Elite: ask where each shot finished (left, right, short, long)
  advanced?: boolean
  // Tee yardage per hole from the course library or the last full-tracking round here, where known.
  yardagesPrefill?: (number | null)[]
  // Optional tee the golfer is playing from ("White", "Yellow"...). Used by the course library.
  tee?: string
  // Stroke index per hole from the course library, where known. Display only.
  strokeIndexPrefill?: (number | null)[]
}

export interface HoleData {
  holeNumber: number
  par: 3 | 4 | 5
  score: number
  fir: boolean | null
  gir: boolean | null
  putts: number | null
  upAndDown: boolean | null
  sandSave: boolean | null
  // UI-only: quick mode "were you in a greenside bunker?" answer — sandSave is derived from this + upAndDown. Not saved to DB.
  bunker?: boolean | null
  shots?: ShotEntry[]
}

export interface RoundWithHoles extends RoundRow {
  holeData: HoleRow[]
}

// Stats derived from holes data
export interface RoundStats {
  fairwaysHit: number
  fairwaysTotal: number
  greensInRegulation: number
  totalPutts: number
  upAndDowns: number
  upAndDownAttempts: number
  sandSaves: number
  sandSaveAttempts: number
  eagles: number
  birdies: number
  pars: number
  bogeys: number
  doubleBogeyPlus: number
}
