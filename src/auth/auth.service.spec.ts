import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { MailService } from '../mail/mail.service';
import { User } from '../database/schema';

describe('AuthService', () => {
  let authService: AuthService;
  let usersServiceMock: {
    create: jest.Mock;
    findByEmail: jest.Mock;
    findById: jest.Mock;
    validatePassword: jest.Mock;
    toResponseDto: jest.Mock;
  };
  let jwtServiceMock: { sign: jest.Mock };
  let mailServiceMock: { sendWelcomeEmail: jest.Mock };

  const mockUser: User = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    email: 'test@example.com',
    username: 'testuser',
    password: '$2b$10$hashedpassword',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    usersServiceMock = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      validatePassword: jest.fn(),
      toResponseDto: jest.fn(),
    };
    jwtServiceMock = { sign: jest.fn() };
    mailServiceMock = { sendWelcomeEmail: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersServiceMock },
        { provide: JwtService, useValue: jwtServiceMock },
        { provide: MailService, useValue: mailServiceMock },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    const createUserDto = {
      email: 'test@example.com',
      username: 'testuser',
      password: 'password123',
    };

    it('should successfully register a new user', async () => {
      usersServiceMock.create.mockResolvedValue(mockUser);
      usersServiceMock.toResponseDto.mockReturnValue({
        id: mockUser.id,
        email: mockUser.email,
        username: mockUser.username,
        createdAt: mockUser.createdAt,
      });
      jwtServiceMock.sign.mockReturnValue('jwt-token');
      mailServiceMock.sendWelcomeEmail.mockReturnValue({
        id: 'mock-id',
        message: 'Queued',
      });

      const result = await authService.register(createUserDto);

      expect(usersServiceMock.create).toHaveBeenCalledWith(createUserDto);
      expect(mailServiceMock.sendWelcomeEmail).toHaveBeenCalledWith(
        mockUser.email,
      );
      expect(jwtServiceMock.sign).toHaveBeenCalledWith({
        sub: mockUser.id,
        email: mockUser.email,
      });
      expect(result).toEqual({
        accessToken: 'jwt-token',
        user: {
          id: mockUser.id,
          email: mockUser.email,
          username: mockUser.username,
          createdAt: mockUser.createdAt,
        },
      });
    });

    it('should throw ConflictException when user already exists', async () => {
      usersServiceMock.create.mockRejectedValue(
        new ConflictException('User with this email already exists'),
      );

      await expect(authService.register(createUserDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('validateUser', () => {
    it('should return user when credentials are valid', async () => {
      usersServiceMock.findByEmail.mockResolvedValue(mockUser);
      usersServiceMock.validatePassword.mockResolvedValue(true);

      const result = await authService.validateUser(
        'test@example.com',
        'password123',
      );

      expect(result).toEqual(mockUser);
    });

    it('should return null when user is not found', async () => {
      usersServiceMock.findByEmail.mockResolvedValue(null);

      const result = await authService.validateUser(
        'nonexistent@example.com',
        'password123',
      );

      expect(result).toBeNull();
    });

    it('should return null when password is invalid', async () => {
      usersServiceMock.findByEmail.mockResolvedValue(mockUser);
      usersServiceMock.validatePassword.mockResolvedValue(false);

      const result = await authService.validateUser(
        'test@example.com',
        'wrongpassword',
      );

      expect(result).toBeNull();
    });
  });

  describe('login', () => {
    it('should return access token and user data', () => {
      usersServiceMock.toResponseDto.mockReturnValue({
        id: mockUser.id,
        email: mockUser.email,
        username: mockUser.username,
        createdAt: mockUser.createdAt,
      });
      jwtServiceMock.sign.mockReturnValue('jwt-token');

      const result = authService.login(mockUser);

      expect(jwtServiceMock.sign).toHaveBeenCalledWith({
        sub: mockUser.id,
        email: mockUser.email,
      });
      expect(result).toEqual({
        accessToken: 'jwt-token',
        user: {
          id: mockUser.id,
          email: mockUser.email,
          username: mockUser.username,
          createdAt: mockUser.createdAt,
        },
      });
    });
  });

  describe('getProfile', () => {
    it('should return user profile when user exists', async () => {
      usersServiceMock.findById.mockResolvedValue(mockUser);
      usersServiceMock.toResponseDto.mockReturnValue({
        id: mockUser.id,
        email: mockUser.email,
        username: mockUser.username,
        createdAt: mockUser.createdAt,
      });

      const result = await authService.getProfile(mockUser.id);

      expect(result).toEqual({
        id: mockUser.id,
        email: mockUser.email,
        username: mockUser.username,
        createdAt: mockUser.createdAt,
      });
    });

    it('should throw UnauthorizedException when user not found', async () => {
      usersServiceMock.findById.mockResolvedValue(null);

      await expect(authService.getProfile('invalid-id')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
