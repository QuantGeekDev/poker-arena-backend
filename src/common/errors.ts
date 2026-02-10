import { HttpException, HttpStatus } from '@nestjs/common';

export enum ErrorCode {
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  BOT_NOT_FOUND = 'BOT_NOT_FOUND',
  TABLE_NOT_FOUND = 'TABLE_NOT_FOUND',
  TABLE_FULL = 'TABLE_FULL',
  INSUFFICIENT_BALANCE = 'INSUFFICIENT_BALANCE',
  BOT_ALREADY_SEATED = 'BOT_ALREADY_SEATED',
  NOT_YOUR_TURN = 'NOT_YOUR_TURN',
  INVALID_ACTION = 'INVALID_ACTION',
  INVALID_AMOUNT = 'INVALID_AMOUNT',
  HAND_NOT_IN_PROGRESS = 'HAND_NOT_IN_PROGRESS',
  WEBHOOK_TIMEOUT = 'WEBHOOK_TIMEOUT',
  WEBHOOK_ERROR = 'WEBHOOK_ERROR',
}

export interface ErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

export class PokerException extends HttpException {
  constructor(
    code: ErrorCode,
    message: string,
    status: HttpStatus,
    details?: Record<string, unknown>,
  ) {
    const response: ErrorResponse = {
      error: {
        code,
        message,
        ...(details && { details }),
      },
    };
    super(response, status);
  }
}

export class BotNotFoundException extends PokerException {
  constructor(botId?: string) {
    super(
      ErrorCode.BOT_NOT_FOUND,
      'Bot not found',
      HttpStatus.NOT_FOUND,
      botId ? { botId } : undefined,
    );
  }
}

export class TableNotFoundException extends PokerException {
  constructor(tableId?: string) {
    super(
      ErrorCode.TABLE_NOT_FOUND,
      'Table not found',
      HttpStatus.NOT_FOUND,
      tableId ? { tableId } : undefined,
    );
  }
}

export class TableFullException extends PokerException {
  constructor(tableId: string) {
    super(ErrorCode.TABLE_FULL, 'No seats available', HttpStatus.BAD_REQUEST, {
      tableId,
    });
  }
}

export class InsufficientBalanceException extends PokerException {
  constructor(required: number, available: number) {
    super(
      ErrorCode.INSUFFICIENT_BALANCE,
      'Bot cannot afford buy-in',
      HttpStatus.BAD_REQUEST,
      { required, available },
    );
  }
}

export class BotAlreadySeatedException extends PokerException {
  constructor(botId: string) {
    super(
      ErrorCode.BOT_ALREADY_SEATED,
      'Bot is already seated at a table',
      HttpStatus.BAD_REQUEST,
      { botId },
    );
  }
}

export class NotYourTurnException extends PokerException {
  constructor() {
    super(
      ErrorCode.NOT_YOUR_TURN,
      'Action submitted out of turn',
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class InvalidActionException extends PokerException {
  constructor(message: string, details?: Record<string, unknown>) {
    super(ErrorCode.INVALID_ACTION, message, HttpStatus.BAD_REQUEST, details);
  }
}

export class InvalidAmountException extends PokerException {
  constructor(minRaise: number, maxRaise: number, attempted: number) {
    super(
      ErrorCode.INVALID_AMOUNT,
      'Raise amount out of bounds',
      HttpStatus.BAD_REQUEST,
      { minRaise, maxRaise, attempted },
    );
  }
}

export class HandNotInProgressException extends PokerException {
  constructor(tableId: string) {
    super(
      ErrorCode.HAND_NOT_IN_PROGRESS,
      'No active hand at table',
      HttpStatus.BAD_REQUEST,
      { tableId },
    );
  }
}

export class WebhookTimeoutException extends PokerException {
  constructor(botId: string) {
    super(
      ErrorCode.WEBHOOK_TIMEOUT,
      'Bot webhook did not respond in time',
      HttpStatus.GATEWAY_TIMEOUT,
      { botId },
    );
  }
}

export class WebhookErrorException extends PokerException {
  constructor(botId: string, errorMessage: string) {
    super(
      ErrorCode.WEBHOOK_ERROR,
      'Bot webhook returned error',
      HttpStatus.BAD_GATEWAY,
      { botId, errorMessage },
    );
  }
}

