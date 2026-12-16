export const DEMO = import.meta.env.VITE_DEMO === '1' || !import.meta.env.VITE_SUPABASE_URL;
export const STORE_KEY = DEMO ? 'sap-demo' : 'sap-live';
export const SCHEMA = 'socialsplus';
export const BUCKET = 'socialsplus';
export const APP_NAME = 'Socials Assist Plus';
/** Largest file the library takes (Supabase limit on this plan). */
export const MAX_UPLOAD = 50 * 1024 * 1024;
