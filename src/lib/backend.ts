/**
 * Where the site's server-side pieces live. Public by design: the same
 * address and key ship in every page, and the database's access rules are
 * what protect it.
 */
export const SUPABASE_URL = 'https://jgxguuviojnwjideytyb.supabase.co';

export const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;
