import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service.js';
import { MailService } from '../mail/mail.service.js';
import { CreateUserDto } from '../users/dto/create-user.dto.js';
import { User } from '../database/schema.js';
import { JwtPayload } from './strategies/jwt.strategy.js';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private mailService: MailService,
  ) {}

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      return null;
    }

    const isPasswordValid = await this.usersService.validatePassword(
      password,
      user.password,
    );
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  async register(createUserDto: CreateUserDto) {
    const user = await this.usersService.create(createUserDto);

    this.mailService.sendWelcomeEmail(user.email);

    const tokens = this.generateTokens(user);

    return {
      ...tokens,
      user: this.usersService.toResponseDto(user),
    };
  }

  login(user: User) {
    const tokens = this.generateTokens(user);

    return {
      ...tokens,
      user: this.usersService.toResponseDto(user),
    };
  }

  private generateTokens(user: User) {
    const payload: JwtPayload = { sub: user.id, email: user.email };

    return {
      accessToken: this.jwtService.sign(payload),
    };
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    return this.usersService.toResponseDto(user);
  }
}

