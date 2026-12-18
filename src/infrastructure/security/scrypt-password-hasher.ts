import { randomBytes, scrypt, timingSafeEqual } from "crypto"
import { IPasswordHasher } from "../../domain/interfaces/password-hasher.interface"

const saltLength = 16
const keyLength = 64
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        scrypt(password, salt, keyLength, scryptOptions, (error, derivedKey) => {
            if (error) {
                reject(error)
                return
            }
            resolve(derivedKey)
        })
    })
}

export class ScryptPasswordHasher implements IPasswordHasher {
    async hash(password: string): Promise<string> {
        const salt = randomBytes(saltLength)
        const key = await deriveKey(password, salt)
        return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`
    }

    async compare(password: string, passwordHash: string): Promise<boolean> {
        const parts = passwordHash.split("$")
        if (parts.length !== 3 || parts[0] !== "scrypt" ||
            !/^[0-9a-f]{32}$/.test(parts[1]) || !/^[0-9a-f]{128}$/.test(parts[2])) {
            throw new Error("Invalid password hash")
        }

        const salt = Buffer.from(parts[1], "hex")
        const expected = Buffer.from(parts[2], "hex")
        const actual = await deriveKey(password, salt)
        return timingSafeEqual(actual, expected)
    }
}
