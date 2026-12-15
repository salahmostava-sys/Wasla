import { type MockQueryResult } from './supabaseClientMock';

export function resetMockTableResults(tableResults: Record<string, MockQueryResult>) {
  for (const key of Object.keys(tableResults)) Reflect.deleteProperty(tableResults, key);
}

