'use server';

import { issueCsrfToken } from '@/src/lib/csrf';

export async function getCsrfToken(): Promise<{ token: string }> {
  const token = await issueCsrfToken();
  return { token };
}
