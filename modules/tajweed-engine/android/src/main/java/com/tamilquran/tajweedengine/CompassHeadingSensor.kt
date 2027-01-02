package com.tamilquran.tajweedengine

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Display
import android.view.Surface
import android.view.WindowManager
import kotlin.math.abs

internal enum class CompassAxis {
  X,
  Y,
  MINUS_X,
  MINUS_Y,
}

/**
 * Pure compass helpers kept Android-free so orientation/throttle behavior can be
 * unit tested on the JVM without SensorManager or device sensors.
 */
internal object CompassHeadingMath {
  const val DEFAULT_MIN_EMIT_INTERVAL_MS = 16L
  const val DEFAULT_MIN_DELTA_DEG = 0.2f

  fun normalizeAzimuth(degrees: Float): Float {
    var value = degrees % 360f
    if (value < 0f) value += 360f
    if (value >= 360f) value -= 360f
    return if (value == 0f) 0f else value
  }

  fun shortestAngleDelta(fromDeg: Float, toDeg: Float): Float {
    var delta = normalizeAzimuth(toDeg) - normalizeAzimuth(fromDeg)
    if (delta > 180f) delta -= 360f
    if (delta <= -180f) delta += 360f
    return delta
  }

  fun remapAxisXForRotation(rotation: Int): CompassAxis = when (rotation) {
    Surface.ROTATION_90 -> CompassAxis.Y
    Surface.ROTATION_180 -> CompassAxis.MINUS_X
    Surface.ROTATION_270 -> CompassAxis.MINUS_Y
    else -> CompassAxis.X
  }

  fun remapAxisYForRotation(rotation: Int): CompassAxis = when (rotation) {
    Surface.ROTATION_90 -> CompassAxis.MINUS_X
    Surface.ROTATION_180 -> CompassAxis.MINUS_Y
    Surface.ROTATION_270 -> CompassAxis.X
    else -> CompassAxis.Y
  }
}

internal class CompassHeadingThrottle(
  private val minIntervalMs: Long = CompassHeadingMath.DEFAULT_MIN_EMIT_INTERVAL_MS,
  private val minDeltaDeg: Float = CompassHeadingMath.DEFAULT_MIN_DELTA_DEG,
) {
  private var hasEmitted = false
  private var lastEmitMs = 0L
  private var lastAzimuth = 0f
  private var lastAccuracy = Int.MIN_VALUE

  fun reset() {
    hasEmitted = false
    lastEmitMs = 0L
    lastAzimuth = 0f
    lastAccuracy = Int.MIN_VALUE
  }

  fun shouldEmit(azimuthDeg: Float, accuracy: Int, nowMs: Long): Boolean {
    if (!hasEmitted) {
      record(azimuthDeg, accuracy, nowMs)
      return true
    }
    val accuracyChanged = accuracy != lastAccuracy
    if (!accuracyChanged) {
      val elapsed = nowMs - lastEmitMs
      val delta = abs(CompassHeadingMath.shortestAngleDelta(lastAzimuth, azimuthDeg))
      if (elapsed < minIntervalMs || delta < minDeltaDeg) {
        return false
      }
    }
    record(azimuthDeg, accuracy, nowMs)
    return true
  }

  private fun record(azimuthDeg: Float, accuracy: Int, nowMs: Long) {
    hasEmitted = true
    lastEmitMs = nowMs
    lastAzimuth = CompassHeadingMath.normalizeAzimuth(azimuthDeg)
    lastAccuracy = accuracy
  }
}

internal data class CompassHeadingStartOutcome(
  val started: Boolean,
  val sensor: String?,
  val reason: String?,
)

/**
 * Fast compass heading stream for the Qibla screen.
 *
 * Uses the hardware-fused TYPE_ROTATION_VECTOR sensor at SENSOR_DELAY_GAME
 * (~50 Hz) with a magnetometer + accelerometer fallback if the fused sensor is
 * absent. All matrix/vector scratch arrays are allocated once; sensor events
 * only compute + emit a tiny throttled `{ azimuth, accuracy }` payload.
 */
internal class CompassHeadingSensor(
  private val context: Context,
  private val onHeading: (azimuth: Float, accuracy: Int) -> Unit,
) : SensorEventListener {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val sensorManager =
    context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
  private val displayManager =
    context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager

  private val rotationMatrix = FloatArray(9)
  private val adjustedRotationMatrix = FloatArray(9)
  private val inclinationMatrix = FloatArray(9)
  private val orientation = FloatArray(3)
  private val gravity = FloatArray(3)
  private val geomagnetic = FloatArray(3)
  private val throttle = CompassHeadingThrottle()

  @Volatile private var running = false
  @Volatile private var usingRotationVector = false
  @Volatile private var gravityValid = false
  @Volatile private var geomagneticValid = false
  @Volatile private var currentAccuracy = SensorManager.SENSOR_STATUS_UNRELIABLE

  @Volatile private var displayRotation: Int = Surface.ROTATION_0

  private val displayListener = object : DisplayManager.DisplayListener {
    override fun onDisplayAdded(displayId: Int) = Unit

    override fun onDisplayRemoved(displayId: Int) = Unit

    override fun onDisplayChanged(displayId: Int) {
      if (displayId == Display.DEFAULT_DISPLAY) {
        updateDisplayRotation()
      }
    }
  }

  @Synchronized
  fun start(): CompassHeadingStartOutcome {
    if (running) {
      return CompassHeadingStartOutcome(
        started = true,
        sensor = if (usingRotationVector) "rotation_vector" else "magnetometer_accelerometer",
        reason = null,
      )
    }
    val manager = sensorManager
      ?: return CompassHeadingStartOutcome(false, null, "sensor_manager_unavailable")

    updateDisplayRotation()
    throttle.reset()
    gravityValid = false
    geomagneticValid = false
    currentAccuracy = SensorManager.SENSOR_STATUS_UNRELIABLE

    val rotationVector = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    if (rotationVector != null) {
      val registered = manager.registerListener(
        this,
        rotationVector,
        SensorManager.SENSOR_DELAY_GAME,
        mainHandler,
      )
      if (registered) {
        usingRotationVector = true
        running = true
        registerDisplayListener()
        return CompassHeadingStartOutcome(true, "rotation_vector", null)
      }
    }

    val magneticField = manager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
    val accelerometer = manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    if (magneticField == null || accelerometer == null) {
      return CompassHeadingStartOutcome(false, null, "compass_sensors_unavailable")
    }
    val magneticRegistered = manager.registerListener(
      this,
      magneticField,
      SensorManager.SENSOR_DELAY_GAME,
      mainHandler,
    )
    val accelRegistered = magneticRegistered && manager.registerListener(
      this,
      accelerometer,
      SensorManager.SENSOR_DELAY_GAME,
      mainHandler,
    )
    if (!magneticRegistered || !accelRegistered) {
      manager.unregisterListener(this)
      return CompassHeadingStartOutcome(false, null, "compass_register_failed")
    }
    usingRotationVector = false
    running = true
    registerDisplayListener()
    return CompassHeadingStartOutcome(true, "magnetometer_accelerometer", null)
  }

  @Synchronized
  fun stop() {
    if (!running) return
    running = false
    usingRotationVector = false
    gravityValid = false
    geomagneticValid = false
    sensorManager?.unregisterListener(this)
    try {
      displayManager?.unregisterDisplayListener(displayListener)
    } catch (_: Throwable) {
    }
    throttle.reset()
  }

  private fun registerDisplayListener() {
    try {
      displayManager?.registerDisplayListener(displayListener, mainHandler)
    } catch (_: Throwable) {
    }
  }

  private fun updateDisplayRotation() {
    val rotation = try {
      val display: Display? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        context.display
      } else {
        @Suppress("DEPRECATION")
        (context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager)?.defaultDisplay
      }
      display?.rotation
    } catch (_: Throwable) {
      null
    }
    displayRotation = rotation ?: Surface.ROTATION_0
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
    if (sensor == null) return
    if (sensor.type == Sensor.TYPE_ROTATION_VECTOR || sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
      currentAccuracy = accuracy
    }
  }

  override fun onSensorChanged(event: SensorEvent) {
    if (!running) return
    val values = event.values
    when (event.sensor.type) {
      Sensor.TYPE_ROTATION_VECTOR -> {
        if (values.size < 3) return
        SensorManager.getRotationMatrixFromVector(rotationMatrix, values)
        val accuracy = eventAccuracy(event.accuracy)
        emitFromRotationMatrix(accuracy, SystemClock.elapsedRealtime())
      }

      Sensor.TYPE_MAGNETIC_FIELD -> {
        if (!usingRotationVector && values.size >= 3) {
          geomagnetic[0] = values[0]
          geomagnetic[1] = values[1]
          geomagnetic[2] = values[2]
          geomagneticValid = true
          if (gravityValid) {
            emitFromGravityAndMagnetic(eventAccuracy(event.accuracy), SystemClock.elapsedRealtime())
          }
        }
      }

      Sensor.TYPE_ACCELEROMETER -> {
        if (!usingRotationVector && values.size >= 3) {
          gravity[0] = values[0]
          gravity[1] = values[1]
          gravity[2] = values[2]
          gravityValid = true
        }
      }
    }
  }

  private fun eventAccuracy(eventAccuracy: Int): Int =
    if (eventAccuracy > SensorManager.SENSOR_STATUS_UNRELIABLE) {
      eventAccuracy
    } else {
      currentAccuracy
    }

  private fun emitFromGravityAndMagnetic(accuracy: Int, nowMs: Long) {
    val ok = SensorManager.getRotationMatrix(
      rotationMatrix,
      inclinationMatrix,
      gravity,
      geomagnetic,
    )
    if (!ok) return
    emitFromRotationMatrix(accuracy, nowMs)
  }

  private fun emitFromRotationMatrix(accuracy: Int, nowMs: Long) {
    val matrix = if (displayRotation == Surface.ROTATION_0) {
      rotationMatrix
    } else {
      val axisX = toSensorAxis(CompassHeadingMath.remapAxisXForRotation(displayRotation))
      val axisY = toSensorAxis(CompassHeadingMath.remapAxisYForRotation(displayRotation))
      if (SensorManager.remapCoordinateSystem(
          rotationMatrix,
          axisX,
          axisY,
          adjustedRotationMatrix,
        )
      ) {
        adjustedRotationMatrix
      } else {
        rotationMatrix
      }
    }
    SensorManager.getOrientation(matrix, orientation)
    val raw = Math.toDegrees(orientation[0].toDouble()).toFloat()
    if (!raw.isFinite()) return
    val azimuth = CompassHeadingMath.normalizeAzimuth(raw)
    if (throttle.shouldEmit(azimuth, accuracy, nowMs)) {
      onHeading(azimuth, accuracy)
    }
  }

  private fun toSensorAxis(axis: CompassAxis): Int = when (axis) {
    CompassAxis.X -> SensorManager.AXIS_X
    CompassAxis.Y -> SensorManager.AXIS_Y
    CompassAxis.MINUS_X -> SensorManager.AXIS_MINUS_X
    CompassAxis.MINUS_Y -> SensorManager.AXIS_MINUS_Y
  }
}
