// La publishable key está diseñada para usarse en el navegador. RLS protege los datos.
// Nunca pongas aquí una secret key ni una service_role key.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const supabase = createClient(
  'https://prflfditbjcvrtqtcuwu.supabase.co',
  'sb_publishable_mJT20kJZOXuiTfIHeKnQgw_YlJsnTWh',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);
