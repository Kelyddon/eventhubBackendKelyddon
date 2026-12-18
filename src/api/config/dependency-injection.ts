import { asFunction, asValue, createContainer } from "awilix"
import { LoginUserUseCase } from "../../application/usecases/login-user.usecase"
import { BootstrapAdminUseCase } from "../../application/usecases/bootstrap-admin.usecase"
import { CreateEventUseCase } from "../../application/usecases/create-event.usecase"
import { DeleteEventUseCase } from "../../application/usecases/delete-event.usecase"
import { GetEventUseCase } from "../../application/usecases/get-event.usecase"
import { ListEventsUseCase } from "../../application/usecases/list-events.usecase"
import { RegisterUserUseCase } from "../../application/usecases/register-user.usecase"
import { UpdateEventUseCase } from "../../application/usecases/update-event.usecase"
import { Category } from "../../domain/entities/category"
import { Venue } from "../../domain/entities/venue"
import { ICategoryRepository } from "../../domain/interfaces/category-repository.interface"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"
import { ITokenService } from "../../domain/interfaces/token-service.interface"
import { IUserRepository } from "../../domain/interfaces/user-repository.interface"
import { IVenueRepository } from "../../domain/interfaces/venue-repository.interface"
import { MemoryCategoryRepository } from "../../infrastructure/repositories/memory-category-repository"
import { MemoryEventRepository } from "../../infrastructure/repositories/memory-event-repository"
import { MemoryUserRepository } from "../../infrastructure/repositories/memory-user-repository"
import { MemoryVenueRepository } from "../../infrastructure/repositories/memory-venue-repository"
import { UuidGenerator } from "../../infrastructure/generators/uuid-generator"
import { ScryptPasswordHasher } from "../../infrastructure/security/scrypt-password-hasher"
import { JwtTokenService } from "../../infrastructure/security/jwt-token-service"
import { getJwtSecret } from "./jwt-secret"

export interface Dependencies {
    userRepository: IUserRepository
    eventRepository: IEventRepository
    categoryRepository: ICategoryRepository
    venueRepository: IVenueRepository
    registerUserUseCase: RegisterUserUseCase
    bootstrapAdminUseCase: BootstrapAdminUseCase
    loginUserUseCase: LoginUserUseCase
    createEventUseCase: CreateEventUseCase
    deleteEventUseCase: DeleteEventUseCase
    getEventUseCase: GetEventUseCase
    listEventsUseCase: ListEventsUseCase
    updateEventUseCase: UpdateEventUseCase
    tokenService: ITokenService
}

export function createDependencies() {
    const container = createContainer<Dependencies>()

    const userRepository = new MemoryUserRepository()
    const passwordHasher = new ScryptPasswordHasher()

    container.register({
        userRepository: asValue(userRepository),
        eventRepository: asValue(new MemoryEventRepository()),
        categoryRepository: asValue(new MemoryCategoryRepository([
            new Category({ id: "tech", name: "Technologie" }),
            new Category({ id: "music", name: "Musique" }),
            new Category({ id: "sport", name: "Sport" }),
        ])),
        venueRepository: asValue(new MemoryVenueRepository([
            new Venue({ id: "venue-1", name: "Salle de conférence", city: "Paris" }),
            new Venue({ id: "venue-2", name: "Salle de spectacle", city: "Lyon" }),
            new Venue({ id: "venue-3", name: "Centre sportif", city: "Lille" }),
        ])),
        registerUserUseCase: asValue(new RegisterUserUseCase(
            userRepository,
            new UuidGenerator(),
            passwordHasher
        )),
        bootstrapAdminUseCase: asValue(new BootstrapAdminUseCase(
            userRepository,
            new UuidGenerator(),
            passwordHasher
        )),
        tokenService: asFunction(() => new JwtTokenService(getJwtSecret())).singleton(),
        loginUserUseCase: asFunction(() => new LoginUserUseCase(
            userRepository,
            passwordHasher,
            container.resolve("tokenService")
        )).singleton(),
        createEventUseCase: asFunction(() => new CreateEventUseCase(
            container.resolve("eventRepository"),
            container.resolve("categoryRepository"),
            container.resolve("venueRepository"),
            new UuidGenerator(),
            { now: () => new Date() }
        )).singleton(),
        getEventUseCase: asFunction(() => new GetEventUseCase(
            container.resolve("eventRepository")
        )).singleton(),
        deleteEventUseCase: asFunction(() => new DeleteEventUseCase(
            container.resolve("eventRepository")
        )).singleton(),
        listEventsUseCase: asFunction(() => new ListEventsUseCase(
            container.resolve("eventRepository")
        )).singleton(),
        updateEventUseCase: asFunction(() => new UpdateEventUseCase(
            container.resolve("eventRepository"),
            container.resolve("categoryRepository"),
            container.resolve("venueRepository"),
            { now: () => new Date() }
        )).singleton(),
    })

    return container
}

const container = createDependencies()

export default container
