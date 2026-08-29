export type InFlightOperationResult<T> =
  | { started: false }
  | { started: true; value: T };

const inFlightOperations = new Map<string, Promise<unknown>>();

export function hasInFlightOperation(key: string): boolean {
  return inFlightOperations.has(key);
}

export function hasInFlightOperationWithPrefix(prefix: string): boolean {
  return [...inFlightOperations.keys()].some((key) => key.startsWith(prefix));
}

export async function runInFlightOperation<T>(
  key: string,
  operation: () => Promise<T>,
): Promise<InFlightOperationResult<T>> {
  if (inFlightOperations.has(key)) return { started: false };

  const pendingOperation = Promise.resolve().then(operation);
  inFlightOperations.set(key, pendingOperation);

  try {
    return { started: true, value: await pendingOperation };
  } finally {
    if (inFlightOperations.get(key) === pendingOperation) {
      inFlightOperations.delete(key);
    }
  }
}
