const serializedOperationTails = new Map<string, Promise<unknown>>();

/**
 * Runs operations with the same stable key in invocation order. A rejection
 * does not poison the queue, and different keys remain independent.
 */
export async function runSerializedOperation<T>(
  key: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = serializedOperationTails.get(key) ?? Promise.resolve();
  const current = previous
    .catch(() => undefined)
    .then(operation);

  serializedOperationTails.set(key, current);
  try {
    return await current;
  } finally {
    if (serializedOperationTails.get(key) === current) {
      serializedOperationTails.delete(key);
    }
  }
}
