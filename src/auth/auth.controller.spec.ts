import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CreateUserDto } from '../users/dto/create-user.dto';

describe('AuthController', () => {
  let controller: AuthController;
  let mockRegister: jest.Mock;
  let mockLogin: jest.Mock;
  let mockGetProfile: jest.Mock;

  const mockUserResponse = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    email: 'test@example.com',
    username: 'testuser',
    createdAt: new Date(),
  };

  const mockAuthResponse = {
    accessToken: 'jwt-token',
    user: mockUserResponse,
  };

  beforeEach(async () => {
    mockRegister = jest.fn();
    mockLogin = jest.fn();
    mockGetProfile = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            register: mockRegister,
            login: mockLogin,
            getProfile: mockGetProfile,
          },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  describe('register', () => {
    const createUserDto: CreateUserDto = {
      email: 'test@example.com',
      username: 'testuser',
      password: 'password123',
    };

    it('should register a new user and return auth response', async () => {
      mockRegister.mockResolvedValue(mockAuthResponse);

      const result = await controller.register(createUserDto);

      expect(mockRegister).toHaveBeenCalledWith(createUserDto);
      expect(result).toEqual(mockAuthResponse);
    });
  });

  describe('login', () => {
    it('should login user and return auth response', () => {
      const mockUser = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        email: 'test@example.com',
        username: 'testuser',
        password: 'hashedpassword',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const mockRequest = { user: mockUser };
      mockLogin.mockReturnValue(mockAuthResponse);

      const result = controller.login(mockRequest);

      expect(mockLogin).toHaveBeenCalledWith(mockUser);
      expect(result).toEqual(mockAuthResponse);
    });
  });

  describe('getProfile', () => {
    it('should return user profile', async () => {
      const mockRequest = {
        user: {
          id: '123e4567-e89b-12d3-a456-426614174000',
          email: 'test@example.com',
        },
      };
      mockGetProfile.mockResolvedValue(mockUserResponse);

      const result = await controller.getProfile(mockRequest);

      expect(mockGetProfile).toHaveBeenCalledWith(mockRequest.user.id);
      expect(result).toEqual(mockUserResponse);
    });
  });
});
