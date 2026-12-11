package expo.modules.progressphotos

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.launch
import java.io.IOException
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.format.ResolverStyle
import java.util.Locale

class ProgressPhotoPickerModule : Module() {
  private data class PickerRequest(val promise: Promise, val multiple: Boolean)

  private var pending: PickerRequest? = null
  private val requestCode = 48732
  private val captureTimestamp = DateTimeFormatter.ofPattern("uuuu:MM:dd HH:mm:ss", Locale.ROOT)
    .withResolverStyle(ResolverStyle.STRICT)

  override fun definition() = ModuleDefinition {
    Name("ProgressPhotoPicker")
    Function("isAvailable") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU }

    AsyncFunction("pickPhoto") { promise: Promise ->
      openPicker(promise, multiple = false)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("pickPhotosWithCaptureDates") { promise: Promise ->
      openPicker(promise, multiple = true)
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { activity, result ->
      if (result.requestCode == requestCode) {
        pending?.let { (promise, multiple) ->
          pending = null
          val data = result.data
          val resolver = activity.contentResolver
          when {
            result.resultCode != Activity.RESULT_OK || data == null -> promise.resolve(null)
            multiple -> {
              val uris = selectedUris(data)
              appContext.backgroundCoroutineScope.launch {
                promise.resolve(uris.map { readCaptureDate(resolver, it) })
              }
            }
            else -> resolveSinglePhoto(resolver, data.data, promise)
          }
        }
      }
    }
  }

  private fun openPicker(promise: Promise, multiple: Boolean) {
    val activity = appContext.currentActivity
    if (activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      promise.reject("ERR_PICKER_UNAVAILABLE", "The Android Photo Picker is unavailable.", null)
      return
    }
    if (pending != null) {
      promise.reject("ERR_PICKER_BUSY", "A photo picker is already open.", null)
      return
    }

    pending = PickerRequest(promise, multiple)
    try {
      val intent = Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
      if (multiple) {
        intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit())
      }
      activity.startActivityForResult(intent, requestCode)
    } catch (error: Exception) {
      pending = null
      promise.reject("ERR_PICKER_OPEN", "Could not open the Android Photo Picker.", error)
    }
  }

  private fun resolveSinglePhoto(resolver: ContentResolver, uri: Uri?, promise: Promise) {
    if (uri?.scheme != ContentResolver.SCHEME_CONTENT) {
      promise.resolve(null)
      return
    }
    try {
      resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      promise.resolve(uri.toString())
    } catch (error: SecurityException) {
      promise.reject("ERR_PICKER_PERMISSION", "Could not retain read access to the selected photo.", error)
    }
  }

  private fun selectedUris(data: Intent): List<Uri> {
    val clip = data.clipData ?: return listOfNotNull(data.data)
    return List(clip.itemCount) { clip.getItemAt(it).uri }.filterNotNull()
  }

  private fun readCaptureDate(resolver: ContentResolver, uri: Uri): Map<String, String> {
    val unreadable = mapOf("uri" to uri.toString(), "failure" to "unreadable")
    if (uri.scheme != ContentResolver.SCHEME_CONTENT) return unreadable

    return try {
      val input = resolver.openInputStream(uri) ?: return unreadable
      val timestamp = input.use { stream ->
        ExifInterface(stream).getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)
      }
      val day = timestamp?.let { LocalDateTime.parse(it.trim(), captureTimestamp).toLocalDate() }
      if (day == null || day.year !in 1..9999) {
        return mapOf("uri" to uri.toString(), "failure" to "missingCaptureDate")
      }
      resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      mapOf("uri" to uri.toString(), "day" to day.toString())
    } catch (_: DateTimeParseException) {
      mapOf("uri" to uri.toString(), "failure" to "missingCaptureDate")
    } catch (_: IOException) {
      unreadable
    } catch (_: RuntimeException) {
      unreadable
    }
  }
}
