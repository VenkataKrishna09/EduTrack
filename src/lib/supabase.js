import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// With no keys set, the app runs in demo mode (data lives in the browser).
export const isDemo = !url || !key
export const supabase = isDemo ? null : createClient(url, key)
export const BUCKET = 'edutrack'
