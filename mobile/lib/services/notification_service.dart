import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/timezone.dart' as tz;
import 'package:timezone/data/latest.dart' as tz;
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:audioplayers/audioplayers.dart';

class NotificationService {
  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  final FlutterLocalNotificationsPlugin _notifications = FlutterLocalNotificationsPlugin();
  AudioPlayer? _audioPlayer;
  bool _initialized = false;

  // Initialize notification service
  Future<void> initialize() async {
    if (kIsWeb || _initialized) return;

    // Initialize audio player for non-web platforms
    _audioPlayer = AudioPlayer();

    // Initialize timezone
    tz.initializeTimeZones();

    // Android initialization settings
    const AndroidInitializationSettings androidSettings =
        AndroidInitializationSettings('@mipmap/ic_launcher');

    // iOS initialization settings
    const DarwinInitializationSettings iosSettings = DarwinInitializationSettings(
      requestAlertPermission: true,
      requestBadgePermission: true,
      requestSoundPermission: true,
    );

    // Initialization settings
    const InitializationSettings initSettings = InitializationSettings(
      android: androidSettings,
      iOS: iosSettings,
    );

    // Initialize plugin
    await _notifications.initialize(
      initSettings,
      onDidReceiveNotificationResponse: _onNotificationTapped,
    );

    // Request permissions
    if (await _notifications.resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>() !=
        null) {
      await _notifications
          .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin>()
          ?.requestNotificationsPermission();
    }

    _initialized = true;
  }

  // Handle notification tap
  void _onNotificationTapped(NotificationResponse response) {
    // Parse payload to get reminder ID
    if (response.payload != null && response.payload!.startsWith('medication_reminder_')) {
      final reminderId = response.payload!.replaceFirst('medication_reminder_', '');
      // Emit a socket event or trigger modal via a callback
      // For now, we'll rely on Socket.IO events for showing the modal
    }
  }

  // Schedule a medication reminder notification
  Future<void> scheduleMedicationReminder({
    required int id,
    required String medicationName,
    required String dosage,
    required DateTime scheduledTime,
    required String soundPreference,
    String? specialInstructions,
  }) async {
    if (kIsWeb || !_initialized) return;

    // Cancel existing notification with same ID
    await _notifications.cancel(id);

    // Create notification details
    final String title = '💊 Medication Reminder';
    final String body = 'Time to take $medicationName${dosage.isNotEmpty ? ' ($dosage)' : ''}';

    // Android notification details
    const AndroidNotificationDetails androidDetails = AndroidNotificationDetails(
      'medication_reminders',
      'Medication Reminders',
      channelDescription: 'Notifications for medication reminders',
      importance: Importance.high,
      priority: Priority.high,
      playSound: true,
      enableVibration: true,
      sound: RawResourceAndroidNotificationSound('notification'),
      icon: '@mipmap/ic_launcher',
    );

    // iOS notification details
    final DarwinNotificationDetails iosDetails = DarwinNotificationDetails(
      presentAlert: true,
      presentBadge: true,
      presentSound: true,
      sound: 'notification.wav',
    );

    // Notification details
    final NotificationDetails details = NotificationDetails(
      android: androidDetails,
      iOS: iosDetails,
    );

    // Schedule notification
    await _notifications.zonedSchedule(
      id,
      title,
      body,
      tz.TZDateTime.from(scheduledTime, tz.local),
      details,
      androidScheduleMode: AndroidScheduleMode.exactAllowWhileIdle,
      uiLocalNotificationDateInterpretation:
          UILocalNotificationDateInterpretation.absoluteTime,
      matchDateTimeComponents: DateTimeComponents.time, // Repeat daily at same time
      payload: 'medication_reminder_$id',
    );
  }

  // Cancel a scheduled notification
  Future<void> cancelNotification(int id) async {
    if (kIsWeb || !_initialized) return;
    await _notifications.cancel(id);
  }

  // Cancel all medication reminders
  Future<void> cancelAllNotifications() async {
    if (kIsWeb || !_initialized) return;
    await _notifications.cancelAll();
  }

  // Play alarm sound based on preference
  Future<void> playAlarmSound(String soundPreference) async {
    if (kIsWeb || _audioPlayer == null) return;

    try {
      // Map sound preference to sound file
      String soundFile;
      switch (soundPreference) {
        case 'gentle':
          soundFile = 'gentle_alarm.mp3';
          break;
        case 'urgent':
          soundFile = 'urgent_alarm.mp3';
          break;
        default:
          soundFile = 'default_alarm.mp3';
      }

      // Try to play custom sound, fallback to system sound
      try {
        await _audioPlayer!.play(AssetSource('sounds/$soundFile'));
      } catch (e) {
        // If custom sound not found, use system notification sound
        try {
          await _audioPlayer!.play(AssetSource('sounds/notification.mp3'));
        } catch (e2) {
          // If that also fails, just continue silently
          print('Error playing alarm sound: $e2');
        }
      }
    } catch (e) {
      // If sound playback fails, just continue
      print('Error playing alarm sound: $e');
    }
  }

  // Stop alarm sound
  Future<void> stopAlarmSound() async {
    if (kIsWeb || _audioPlayer == null) return;
    try {
      await _audioPlayer!.stop();
    } catch (e) {
      print('Error stopping alarm sound: $e');
    }
  }

  // Get notification ID from reminder ID (hash to int)
  int getNotificationId(String reminderId) {
    return reminderId.hashCode.abs() % 2147483647; // Max int32
  }
}

