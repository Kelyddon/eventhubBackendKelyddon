import { BootstrapAdminUseCase } from "../../application/usecases/bootstrap-admin.usecase"
import { ValidationError } from "../../domain/errors/validation.error"

export async function initializeAdministrator(
    usecase: BootstrapAdminUseCase,
    env: NodeJS.ProcessEnv
): Promise<void> {
    const enabled = env.ADMIN_BOOTSTRAP
    if (enabled === undefined || enabled === "false") {
        return
    }
    if (enabled !== "true") {
        throw new ValidationError("ADMIN_BOOTSTRAP must be true or false")
    }

    const { ADMIN_NAME: name, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = env
    if (!name || !email || !password) {
        throw new ValidationError("ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD are required when ADMIN_BOOTSTRAP is true")
    }
    await usecase.execute({ name, email, password })
}
