package expo.modules.backupdocument

import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

private class BackupTooLargeException : CodedException("The backup exceeds the 512 MiB limit.")

class BackupDocumentModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BackupDocument")

    AsyncFunction("copyToCache") { source: String, maxBytes: Long ->
      val context = appContext.reactContext ?: error("No React context")
      val uri = Uri.parse(source)
      require(uri.scheme == "content") { "Expected a document URI." }
      val target = File.createTempFile("blzgym-import-", ".json", context.cacheDir)
      try {
        val stream = context.contentResolver.openInputStream(uri) ?: error("Could not open the selected document.")
        stream.use { input ->
          target.outputStream().use { output ->
            val buffer = ByteArray(256 * 1024)
            var total = 0L
            while (true) {
              val count = input.read(buffer, 0, minOf(buffer.size.toLong(), maxBytes - total + 1).toInt())
              if (count < 0) break
              total += count
              if (total > maxBytes) throw BackupTooLargeException()
              output.write(buffer, 0, count)
            }
          }
        }
        Uri.fromFile(target).toString()
      } catch (error: Exception) {
        target.delete()
        throw error
      }
    }
  }
}
