import { Injectable, Inject, ConflictException } from '@nestjs/common';
import { eq, or } from 'drizzle-orm';
import * as bcrypt from 'bcrypt';
import { DRIZZLE } from '../database/database.module.js';
import { users, User } from '../database/schema.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../database/schema.js';

@Injectable()
export class UsersService {
  constructor(@Inject(DRIZZLE) private db: PostgresJsDatabase<typeof schema>) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const existingUser = await this.db
      .select()
      .from(users)
      .where(
        or(
          eq(users.email, createUserDto.email),
          eq(users.username, createUserDto.username),
        ),
      )
      .limit(1);

    if (existingUser.length > 0) {
      if (existingUser[0].email === createUserDto.email) {
        throw new ConflictException('User with this email already exists');
      }
      throw new ConflictException('User with this username already exists');
    }

    const hashedPassword = await bcrypt.hash(createUserDto.password, 12);

    const [user] = await this.db
      .insert(users)
      .values({
        email: createUserDto.email,
        username: createUserDto.username,
        password: hashedPassword,
      })
      .returning();

    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return user || null;
  }

  async findById(id: string): Promise<User | null> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return user || null;
  }

  async validatePassword(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  toResponseDto(user: User) {
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      createdAt: user.createdAt,
    };
  }
}
