import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { DRIZZLE } from '../database/database.module';
import { User } from '../database/schema';

jest.mock('bcrypt');

interface MockDbChain {
  select: jest.Mock<MockDbChain>;
  from: jest.Mock<MockDbChain>;
  where: jest.Mock<MockDbChain>;
  limit: jest.Mock<Promise<User[]>>;
  insert: jest.Mock<MockDbChain>;
  values: jest.Mock<MockDbChain>;
  returning: jest.Mock<Promise<User[]>>;
}

describe('UsersService', () => {
  let service: UsersService;
  let mockDb: MockDbChain;

  const mockUser: User = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    email: 'test@example.com',
    username: 'testuser',
    password: '$2b$10$hashedpassword',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    const createMockDb = (): MockDbChain => {
      const chain: Partial<MockDbChain> = {};
      chain.select = jest.fn().mockReturnValue(chain);
      chain.from = jest.fn().mockReturnValue(chain);
      chain.where = jest.fn().mockReturnValue(chain);
      chain.limit = jest.fn().mockResolvedValue([]);
      chain.insert = jest.fn().mockReturnValue(chain);
      chain.values = jest.fn().mockReturnValue(chain);
      chain.returning = jest.fn().mockResolvedValue([mockUser]);
      return chain as MockDbChain;
    };

    mockDb = createMockDb();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: DRIZZLE,
          useValue: mockDb,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    const createUserDto = {
      email: 'test@example.com',
      username: 'testuser',
      password: 'password123',
    };

    it('should successfully create a new user', async () => {
      (bcrypt.hash as jest.Mock).mockResolvedValue('$2b$10$hashedpassword');
      mockDb.limit.mockResolvedValue([]);

      const result = await service.create(createUserDto);

      expect(bcrypt.hash).toHaveBeenCalledWith(createUserDto.password, 12);
      expect(mockDb.insert).toHaveBeenCalled();
      expect(result).toEqual(mockUser);
    });

    it('should throw ConflictException if user with email already exists', async () => {
      mockDb.limit.mockResolvedValue([mockUser]);

      await expect(service.create(createUserDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw ConflictException if user with username already exists', async () => {
      const existingUser = { ...mockUser, email: 'different@example.com' };
      mockDb.limit.mockResolvedValue([existingUser]);

      await expect(service.create(createUserDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('findByEmail', () => {
    it('should return user when found', async () => {
      mockDb.limit.mockResolvedValue([mockUser]);

      const result = await service.findByEmail('test@example.com');

      expect(result).toEqual(mockUser);
    });

    it('should return null when user not found', async () => {
      mockDb.limit.mockResolvedValue([]);

      const result = await service.findByEmail('nonexistent@example.com');

      expect(result).toBeNull();
    });
  });

  describe('findById', () => {
    it('should return user when found', async () => {
      mockDb.limit.mockResolvedValue([mockUser]);

      const result = await service.findById(mockUser.id);

      expect(result).toEqual(mockUser);
    });

    it('should return null when user not found', async () => {
      mockDb.limit.mockResolvedValue([]);

      const result = await service.findById('invalid-id');

      expect(result).toBeNull();
    });
  });

  describe('validatePassword', () => {
    it('should return true for valid password', async () => {
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.validatePassword(
        'password123',
        '$2b$10$hashedpassword',
      );

      expect(result).toBe(true);
    });

    it('should return false for invalid password', async () => {
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      const result = await service.validatePassword(
        'wrongpassword',
        '$2b$10$hashedpassword',
      );

      expect(result).toBe(false);
    });
  });

  describe('toResponseDto', () => {
    it('should transform user to response DTO without password', () => {
      const result = service.toResponseDto(mockUser);

      expect(result).toEqual({
        id: mockUser.id,
        email: mockUser.email,
        username: mockUser.username,
        createdAt: mockUser.createdAt,
      });
      expect(result).not.toHaveProperty('password');
    });
  });
});
