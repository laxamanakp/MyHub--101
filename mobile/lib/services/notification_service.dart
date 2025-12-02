import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/timezone.dart' as tz;
import 'package:timezone/data/latest.dart' as tz;
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:audioplayers/audioplayers.dart';
import 'dart:convert';
import 'dart:async';

// Callback type for notification events
typedef NotificationCallback = void Function(Map<String, dynamic> reminderData);

class NotificationService {
  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  final FlutterLocalNotificationsPlugin _notifications = FlutterLocalNotificationsPlugin();
  AudioPlayer? _audioPlayer;
  bool _initialized = false;
  NotificationCallback? _notificationCallback;
  // Store scheduled reminders for periodic checking
  final Map<int, Map<String, dynamic>> _scheduledReminders = {};
  Timer? _reminderCheckTimer;

  // Initialize notification service
  Future<void> initialize() async {
    if (_initialized) return;

    // Initialize audio player (works on mobile and web)
    _audioPlayer = AudioPlayer();

    // Initialize timezone (only needed for mobile notifications)
    if (!kIsWeb) {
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

      // Initialize plugin with notification response handler
      // This handles both foreground and background notification taps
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
    }

    _initialized = true;
    
    // Start periodic check for reminders that should fire (works on web too)
    _startReminderCheckTimer();
  }

  // Start timer to check for reminders that should fire
  void _startReminderCheckTimer() {
    // Check every 15 seconds if any reminder should fire (more responsive)
    _reminderCheckTimer?.cancel();
    _reminderCheckTimer = Timer.periodic(const Duration(seconds: 15), (timer) {
      _checkForDueReminders();
      _resetDailyTriggers();
    });
    
    // Also check immediately
    _checkForDueReminders();
  }

  // Reset daily triggers when day changes
  void _resetDailyTriggers() {
    final now = DateTime.now();
    final today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    
    _scheduledReminders.forEach((id, reminderData) {
      final lastTriggered = reminderData['last_triggered_date'] as String?;
      if (lastTriggered != null && lastTriggered != today) {
        // Day has changed, reset trigger
        reminderData['last_triggered_date'] = null;
      }
    });
  }

  // Check if any scheduled reminders should fire now
  void _checkForDueReminders() {
    if (_notificationCallback == null) {
      print('Notification callback not set');
      return;
    }
    
    if (_scheduledReminders.isEmpty) {
      print('No scheduled reminders to check');
      return;
    }
    
    final now = DateTime.now();
    final currentHour = now.hour;
    final currentMinute = now.minute;
    
    print('Checking reminders at ${currentHour.toString().padLeft(2, '0')}:${currentMinute.toString().padLeft(2, '0')} - ${_scheduledReminders.length} reminders scheduled');
    
    // Check each scheduled reminder
    _scheduledReminders.forEach((notificationId, reminderData) {
      try {
        final reminderHour = reminderData['reminder_hour'] as int? ?? 9;
        final reminderMinute = reminderData['reminder_minute'] as int? ?? 0;
        final medicationName = reminderData['medication_name']?.toString() ?? 'Medication';
        
        print('Checking reminder: $medicationName at ${reminderHour.toString().padLeft(2, '0')}:${reminderMinute.toString().padLeft(2, '0')}');
        
        // Check if current time matches reminder time (exact match)
        if (reminderHour == currentHour && reminderMinute == currentMinute) {
          // Check if we already triggered this reminder today
          final lastTriggered = reminderData['last_triggered_date'] as String?;
          final today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
          
          print('Time match! Last triggered: $lastTriggered, Today: $today');
          
          if (lastTriggered != today) {
            print('Triggering reminder for $medicationName');
            
            // Trigger the reminder
            final reminderPayload = {
              'reminder_id': reminderData['reminder_id']?.toString() ?? '',
              'medication_name': medicationName,
              'dosage': reminderData['dosage']?.toString() ?? '',
              'sound_preference': reminderData['sound_preference']?.toString() ?? 'default',
              'special_instructions': reminderData['special_instructions']?.toString(),
              'prescription_id': reminderData['prescription_id']?.toString(),
            };
            
            // Mark as triggered today
            reminderData['last_triggered_date'] = today;
            
            // Trigger callback
            _notificationCallback!(reminderPayload);
          } else {
            print('Reminder already triggered today');
          }
        }
      } catch (e) {
        print('Error checking reminder $notificationId: $e');
      }
    });
  }

  // Set callback for notification events
  void setNotificationCallback(NotificationCallback? callback) {
    _notificationCallback = callback;
  }

  // Handle notification tap and reception
  void _onNotificationTapped(NotificationResponse response) {
    if (response.payload == null) return;
    
    try {
      // Try to parse as JSON (new format with full reminder data)
      final payloadData = jsonDecode(response.payload!);
      if (payloadData is Map<String, dynamic> && payloadData['type'] == 'medication_reminder') {
        // Extract reminder data from payload
        final reminderData = {
          'reminder_id': payloadData['reminder_id']?.toString() ?? '',
          'medication_name': payloadData['medication_name']?.toString() ?? 'Medication',
          'dosage': payloadData['dosage']?.toString() ?? '',
          'sound_preference': payloadData['sound_preference']?.toString() ?? 'default',
          'special_instructions': payloadData['special_instructions']?.toString(),
          'prescription_id': payloadData['prescription_id']?.toString(),
        };
        
        // Trigger callback with reminder data
        if (_notificationCallback != null) {
          _notificationCallback!(reminderData);
        }
        return;
      }
    } catch (e) {
      // If JSON parsing fails, try old format (backward compatibility)
      if (response.payload!.startsWith('medication_reminder_')) {
        final reminderId = response.payload!.replaceFirst('medication_reminder_', '');
        // For old format, we can't get full data, so just trigger with minimal data
        if (_notificationCallback != null) {
          _notificationCallback!({
            'reminder_id': reminderId,
            'medication_name': 'Medication',
            'dosage': '',
            'sound_preference': 'default',
          });
        }
      }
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
    String? reminderId,
    String? prescriptionId,
  }) async {
    if (!_initialized) return;

    // Cancel existing notification with same ID (only on mobile)
    if (!kIsWeb) {
      await _notifications.cancel(id);
    }

    // Create notification details
    final String title = '💊 Medication Reminder';
    final String body = 'Time to take $medicationName${dosage.isNotEmpty ? ' ($dosage)' : ''}';

    // Android notification details - configure for foreground display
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
      channelShowBadge: true,
      enableLights: true,
    );

    // iOS notification details
    final DarwinNotificationDetails iosDetails = DarwinNotificationDetails(
      presentAlert: true,
      presentBadge: true,
      presentSound: true,
      sound: 'notification.wav',
      interruptionLevel: InterruptionLevel.timeSensitive,
    );

    // Notification details
    final NotificationDetails details = NotificationDetails(
      android: androidDetails,
      iOS: iosDetails,
    );

    // Create payload with full reminder data as JSON
    final payloadData = {
      'type': 'medication_reminder',
      'reminder_id': reminderId ?? id.toString(),
      'medication_name': medicationName,
      'dosage': dosage,
      'sound_preference': soundPreference,
      'special_instructions': specialInstructions,
      'prescription_id': prescriptionId,
    };
    final payload = jsonEncode(payloadData);

    // Schedule notification (only on mobile)
    if (!kIsWeb) {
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
        payload: payload,
      );
    }
    
    // Store reminder data for periodic checking (works on web too)
    // Extract hour and minute from scheduled time (which repeats daily)
    final reminderHour = scheduledTime.hour;
    final reminderMinute = scheduledTime.minute;
    _scheduledReminders[id] = {
      'reminder_id': reminderId ?? id.toString(),
      'medication_name': medicationName,
      'dosage': dosage,
      'sound_preference': soundPreference,
      'special_instructions': specialInstructions,
      'prescription_id': prescriptionId,
      'reminder_hour': reminderHour,
      'reminder_minute': reminderMinute,
      'last_triggered_date': null,
    };
    
    print('Scheduled reminder: $medicationName at ${reminderHour.toString().padLeft(2, '0')}:${reminderMinute.toString().padLeft(2, '0')} (ID: $id)');
    print('Total scheduled reminders: ${_scheduledReminders.length}');
    
    // Check immediately if this reminder should fire now
    Future.delayed(const Duration(milliseconds: 500), () {
      _checkForDueReminders();
    });
  }

  // Cancel a scheduled notification
  Future<void> cancelNotification(int id) async {
    if (!_initialized) return;
    if (!kIsWeb) {
      await _notifications.cancel(id);
    }
    _scheduledReminders.remove(id);
  }

  // Cancel all medication reminders
  Future<void> cancelAllNotifications() async {
    if (!_initialized) return;
    if (!kIsWeb) {
      await _notifications.cancelAll();
    }
    _scheduledReminders.clear();
  }

  // Play alarm sound based on preference
  Future<void> playAlarmSound(String soundPreference) async {
    if (_audioPlayer == null) return;

    try {
      // Always use the dedicated medication voice prompt if available
      // This works on both mobile and web as an asset.
      await _audioPlayer!.play(AssetSource('sounds/drink_medicine_now.mp3'));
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

