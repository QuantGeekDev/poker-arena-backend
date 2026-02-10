import { Controller, Get, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DRIZZLE } from '../database/database.module.js';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

interface HealthStatus {
  status: 'ok' | 'error';
  timestamp: string;
  uptime: number;
  version: string;
  checks?: {
    database?: {
      status: 'ok' | 'error';
      responseTime?: number;
    };
  };
}

@Controller('health')
export class HealthController {
  constructor(
    private configService: ConfigService,
    @Inject(DRIZZLE) private db: PostgresJsDatabase,
  ) {}

  @Get()
  getHealth(): HealthStatus {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version || '0.0.1',
    };
  }

  @Get('live')
  getLiveness(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  async getReadiness(): Promise<HealthStatus> {
    const startTime = Date.now();
    let dbStatus: 'ok' | 'error' = 'ok';

    try {
      await this.db.execute(sql`SELECT 1`);
    } catch {
      dbStatus = 'error';
    }

    const responseTime = Date.now() - startTime;

    return {
      status: dbStatus === 'ok' ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version || '0.0.1',
      checks: {
        database: {
          status: dbStatus,
          responseTime,
        },
      },
    };
  }
}

