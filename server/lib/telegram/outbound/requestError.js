/** Error type for Telegram request/delivery failures; carries the HTTP status to answer with. */

export class TelegramRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'TelegramRequestError';
    this.status = status;
  }
}
