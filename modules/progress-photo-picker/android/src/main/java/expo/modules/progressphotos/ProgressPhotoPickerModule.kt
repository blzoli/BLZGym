package expo.modules.progressphotos

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.provider.MediaStore
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ProgressPhotoPickerModule : Module() {
  private var pending: Promise? = null
  private val requestCode = 48732

  override fun definition() = ModuleDefinition {
    Name("ProgressPhotoPicker")
    Function("isAvailable") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU }

    AsyncFunction("pickPhoto") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        promise.reject("ERR_PICKER_UNAVAILABLE", "The Android Photo Picker is unavailable.", null)
      } else if (pending != null) {
        promise.reject("ERR_PICKER_BUSY", "A photo picker is already open.", null)
      } else {
        pending = promise
        try {
          val intent = Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
          activity.startActivityForResult(intent, requestCode)
        } catch (error: Exception) {
          pending = null
          promise.reject("ERR_PICKER_OPEN", "Could not open the Android Photo Picker.", error)
        }
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { activity, result ->
      if (result.requestCode == requestCode) {
        pending?.let { promise ->
          pending = null
          val uri = result.data?.data
          if (result.resultCode == Activity.RESULT_OK && uri?.scheme == "content") {
            try {
              // Photo Picker grants access only to the selection. Persist read access only.
              activity.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
              promise.resolve(uri.toString())
            } catch (error: SecurityException) {
              promise.reject("ERR_PICKER_PERMISSION", "Could not retain read access to the selected photo.", error)
            }
          } else {
            promise.resolve(null)
          }
        }
      }
    }
  }
}
