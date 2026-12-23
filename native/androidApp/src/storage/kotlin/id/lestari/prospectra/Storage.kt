package id.lestari.prospectra

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The session, encrypted with a key that never leaves the phone's secure hardware. */
class Vault(context: Context) : Store {
    private val p = context.getSharedPreferences("vault", Context.MODE_PRIVATE)
    private val key: SecretKey by lazy {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("vault", null) as SecretKey?) ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(
                KeyGenParameterSpec.Builder("vault", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build(),
            )
            generateKey()
        }
    }

    // A restored or reset phone cannot open old values. That means signing in again, not a crash.
    override fun get(key: String): String? = p.getString(key, null)?.let {
        runCatching {
            val raw = Base64.decode(it, Base64.NO_WRAP)
            val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, this@Vault.key, GCMParameterSpec(128, raw, 0, 12)) }
            String(c.doFinal(raw, 12, raw.size - 12))
        }.getOrNull()
    }

    override fun set(key: String, value: String?) {
        if (value == null) return p.edit().remove(key).apply()
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, this@Vault.key) }
        p.edit().putString(key, Base64.encodeToString(c.iv + c.doFinal(value.toByteArray()), Base64.NO_WRAP)).apply()
    }

    override fun clear() = p.edit().clear().apply()
}

/** Earlier answers for offline reading, in the application's private folder. */
class Files(private val dir: File) : Store {
    private fun file(key: String) = File(dir, MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) })
    override fun get(key: String) = file(key).takeIf { it.exists() }?.readText()
    override fun set(key: String, value: String?) {
        if (value == null) return file(key).delete().let { }
        dir.mkdirs()
        // Written aside first, so a full disk or a crash never leaves half an answer.
        val part = File(dir, "part-${System.nanoTime()}")
        part.writeText(value)
        part.renameTo(file(key))
        dir.listFiles()?.takeIf { it.size > 200 }?.sortedBy { it.lastModified() }?.take(50)?.forEach { it.delete() }
    }
    override fun clear() { dir.deleteRecursively() }
}
