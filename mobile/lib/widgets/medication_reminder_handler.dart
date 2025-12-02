import 'package:flutter/material.dart';
import '../services/socket_service.dart';
import '../services/api_service.dart';
import '../services/notification_service.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'dart:convert';

/// Widget that handles medication reminder notifications from Socket.IO
/// This should be added to the app's root widget to listen for real-time reminders
class MedicationReminderHandler extends StatefulWidget {
  final Widget child;
  
  const MedicationReminderHandler({
    Key? key,
    required this.child,
  }) : super(key: key);

  @override
  State<MedicationReminderHandler> createState() => _MedicationReminderHandlerState();
}

class _MedicationReminderHandlerState extends State<MedicationReminderHandler> {
  final NotificationService _notificationService = NotificationService();
  final FlutterTts _flutterTts = FlutterTts();
  Map<String, dynamic>? _activeReminder;
  Map<String, Map<String, dynamic>> _prescriptionItemsCache = {};
  bool _isButtonDisabled = false;
  String? _disabledMessage;

  @override
  void initState() {
    super.initState();
    _initializeNotifications();
    _setupSocketListeners();
    // Configure text-to-speech for medication alerts
    _flutterTts.setLanguage('en-US');
    _flutterTts.setSpeechRate(0.5);
    _flutterTts.setPitch(1.0);
    _flutterTts.awaitSpeakCompletion(true);
  }

  @override
  void dispose() {
    _flutterTts.stop();
    super.dispose();
  }

  Future<void> _initializeNotifications() async {
    await _notificationService.initialize();
    // Register callback to handle local notification events
    _notificationService.setNotificationCallback(_handleLocalNotification);
  }

  // Handle local notification events (when notification fires)
  void _handleLocalNotification(Map<String, dynamic> reminderData) {
    // Use the same handler as Socket.IO events
    _handleMedicationReminder(reminderData);
  }

  void _setupSocketListeners() {
    // Listen for medication reminder notifications
    SocketService.onMedicationReminder((data) {
      // Convert data to Map if it's not already
      Map<String, dynamic> reminderData;
      if (data is Map) {
        reminderData = Map<String, dynamic>.from(data);
      } else if (data is String) {
        try {
          reminderData = jsonDecode(data) as Map<String, dynamic>;
        } catch (e) {
          reminderData = {'message': 'Medication reminder'};
        }
      } else {
        reminderData = {'message': 'Medication reminder'};
      }
      _handleMedicationReminder(reminderData);
    });
  }

  Future<void> _handleMedicationReminder(Map<String, dynamic> reminderData) async {
    final reminderId = reminderData['reminder_id']?.toString() ?? '';
    final medicationName = reminderData['medication_name']?.toString() ?? 'your medicine';
    final dosage = reminderData['dosage']?.toString() ?? '';
    final soundPreference = reminderData['sound_preference']?.toString() ?? 'default';
    final specialInstructions = reminderData['special_instructions']?.toString();
    final prescriptionId = reminderData['prescription_id']?.toString();

    // Load prescription items if available
    if (prescriptionId != null && prescriptionId.isNotEmpty) {
      await _loadPrescriptionItems(prescriptionId);
    }

    // Before playing sound or showing modal, check DB in real time:
    // if there is already an adherence record for today (taken or missed),
    // skip this reminder entirely.
    final shouldSkip = await _shouldSkipReminderForToday(prescriptionId);
    if (shouldSkip) {
      return;
    }

    // Check if button should be disabled
    await _checkButtonState(prescriptionId, medicationName, reminderData);

    // Play alarm sound
    await _notificationService.playAlarmSound(soundPreference);

    // Speak medication reminder using TTS (only on platforms where TTS is supported)
    if (!kIsWeb) {
      try {
        final String spokenMedName =
            (medicationName.isNotEmpty ? medicationName : 'your medicine');
        final String spokenDosage =
            dosage.isNotEmpty ? ' $dosage' : '';
        final String message =
            'Drink your medicine now. Please take $spokenMedName$spokenDosage.';

        await _flutterTts.stop();
        await _flutterTts.speak(message);
      } catch (e) {
        // If TTS fails, just log and continue with normal flow
        debugPrint('Error speaking medication reminder: $e');
      }
    }

    // Store active reminder
    setState(() {
      _activeReminder = {
        'reminder_id': reminderId,
        'medication_name': medicationName,
        'dosage': dosage,
        'special_instructions': specialInstructions,
        'prescription_id': prescriptionId,
        'frequency': reminderData['frequency']?.toString(),
        'reminder_time': reminderData['reminder_time']?.toString(),
      };
    });

    // Show simple modal dialog
    if (mounted) {
      _showMedicationReminderModal();
    }
  }

  /// Check the database in real time to see if today's dose for this
  /// prescription has already been recorded (taken or missed).
  /// If there is any adherence record for today for this prescription,
  /// we skip playing the alarm and showing the modal.
  Future<bool> _shouldSkipReminderForToday(String? prescriptionId) async {
    if (prescriptionId == null || prescriptionId.isEmpty) {
      return false; // Cannot match adherence without prescription link
    }

    try {
      // Get current user to determine patientId
      final userResult = await ApiService.getCurrentUser();
      if (userResult['success'] != true || userResult['user'] == null) {
        return false;
      }

      final user = userResult['user'];
      final patientId = user['patient_id'] ??
          user['patient']?['patient_id'] ??
          user['user_id'];

      if (patientId == null) {
        return false;
      }

      // Fetch adherence records for this patient in real time
      final adherenceResult =
          await ApiService.getMedicationAdherence(patientId: patientId.toString());

      if (adherenceResult['success'] != true) {
        return false;
      }

      final List<dynamic> records = adherenceResult['data'] ?? [];

      final now = DateTime.now();
      final todayStr =
          '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';

      // Check if there is any record for this prescription and today's date
      final alreadyRecorded = records.any((record) {
        final map = Map<String, dynamic>.from(record as Map);
        final recPrescriptionId = map['prescription_id']?.toString();
        final rawDate = map['adherence_date']?.toString() ?? '';
        final recDateOnly = rawDate.split(' ').first;
        if (recPrescriptionId != prescriptionId || recDateOnly != todayStr) {
          return false;
        }
        // Any record (taken true/false) counts as already handled
        return true;
      });

      return alreadyRecorded;
    } catch (e) {
      // On any error, do not skip the reminder (fail open)
      debugPrint('Error checking adherence before reminder: $e');
      return false;
    }
  }
  
  // Load prescription items for a specific prescription
  Future<void> _loadPrescriptionItems(String prescriptionId) async {
    // Check cache first
    if (_prescriptionItemsCache.containsKey(prescriptionId)) {
      return;
    }
    
    try {
      final result = await ApiService.getPrescriptionWithItems(prescriptionId);
      if (result['success'] == true && result['data'] != null) {
        final prescription = result['data'] as Map<String, dynamic>;
        if (mounted) {
          setState(() {
            _prescriptionItemsCache[prescriptionId] = prescription;
          });
        }
      }
    } catch (e) {
      // Error loading prescription items - will be handled gracefully
      print('Error loading prescription items: $e');
    }
  }
  
  // Check if prescription is still active
  bool _isPrescriptionActive(String? prescriptionId) {
    if (prescriptionId == null || prescriptionId.isEmpty) {
      return true; // If no prescription, assume active
    }
    
    final prescription = _prescriptionItemsCache[prescriptionId];
    if (prescription == null) {
      return true; // If not loaded yet, assume active
    }
    
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    
    // Check end_date if available
    if (prescription['end_date'] != null) {
      try {
        final endDate = DateTime.parse(prescription['end_date']);
        final endDateOnly = DateTime(endDate.year, endDate.month, endDate.day);
        if (today.isAfter(endDateOnly)) {
          return false; // Prescription has ended
        }
      } catch (e) {
        // Error parsing date, continue with duration check
      }
    }
    
    // Check duration_days if available
    if (prescription['start_date'] != null && prescription['duration_days'] != null) {
      try {
        final startDate = DateTime.parse(prescription['start_date']);
        final startDateOnly = DateTime(startDate.year, startDate.month, startDate.day);
        final durationDays = prescription['duration_days'] is int
            ? prescription['duration_days'] as int
            : int.tryParse(prescription['duration_days'].toString()) ?? 0;
        
        if (durationDays > 0) {
          final endDate = startDateOnly.add(Duration(days: durationDays));
          if (today.isAfter(endDate)) {
            return false; // Prescription has ended
          }
        }
      } catch (e) {
        // Error parsing, assume active
      }
    }
    
    // Check items for duration_days
    if (prescription['items'] != null) {
      final items = prescription['items'] as List;
      for (var item in items) {
        final itemMap = Map<String, dynamic>.from(item as Map);
        if (itemMap['duration_days'] != null && prescription['start_date'] != null) {
          try {
            final startDate = DateTime.parse(prescription['start_date']);
            final startDateOnly = DateTime(startDate.year, startDate.month, startDate.day);
            final durationDays = itemMap['duration_days'] is int
                ? itemMap['duration_days'] as int
                : int.tryParse(itemMap['duration_days'].toString()) ?? 0;
            
            if (durationDays > 0) {
              final endDate = startDateOnly.add(Duration(days: durationDays));
              if (today.isAfter(endDate)) {
                return false; // Prescription item has ended
              }
            }
          } catch (e) {
            // Error parsing, continue
          }
        }
      }
    }
    
    return true; // Prescription is still active
  }
  
  // Check button state based on prescription and next reminder time
  Future<void> _checkButtonState(String? prescriptionId, String? medicationName, Map<String, dynamic> reminderData) async {
    bool isDisabled = false;
    String? message;
    
    // Check if prescription has ended
    if (prescriptionId != null && prescriptionId.isNotEmpty) {
      if (!_isPrescriptionActive(prescriptionId)) {
        isDisabled = true;
        message = 'This prescription has ended.';
      }
    }
    
    // Note: We don't check next reminder time in the handler modal
    // because the reminder is already triggered, so the user should be able to mark it as taken
    // The button disable logic for "next reminder time" is handled in the medications screen
    
    if (mounted) {
      setState(() {
        _isButtonDisabled = isDisabled;
        _disabledMessage = message;
      });
    }
  }

  void _showMedicationReminderModal() {
    if (_activeReminder == null || !mounted) return;

    showDialog(
      context: context,
      barrierDismissible: false, // Prevent dismissing by tapping outside
      builder: (BuildContext context) {
        return PopScope(
          canPop: false, // Prevent back button from closing
          child: AlertDialog(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
            ),
            title: Text(
              "It's time to take your medicine now!",
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w600,
              ),
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (_activeReminder!['medication_name'] != null)
                  Text(
                    _activeReminder!['medication_name'],
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                if (_activeReminder!['dosage'] != null &&
                    _activeReminder!['dosage'].toString().isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Dosage: ${_activeReminder!['dosage']}',
                    style: TextStyle(
                      fontSize: 14,
                      color: Colors.grey[700],
                    ),
                  ),
                ],
              ],
            ),
            actions: [
              LayoutBuilder(
                builder: (context, constraints) {
                  final takenLabel =
                      _isButtonDisabled ? 'Prescription Ended' : 'Taken';

                  final buttons = [
                    // Cancel -> treat as missed
                    TextButton(
                      onPressed: () async {
                        await _notificationService.stopAlarmSound();
                        if (mounted) Navigator.of(context).pop();
                        await _recordAdherence(taken: false);
                      },
                      style: TextButton.styleFrom(
                        foregroundColor: Colors.orange,
                      ),
                      child: const Text(
                        'Cancel',
                        style: TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
                    ElevatedButton(
                      onPressed: _isButtonDisabled
                          ? null
                          : () async {
                              await _notificationService.stopAlarmSound();
                              if (mounted) Navigator.of(context).pop();
                              await _recordAdherence(taken: true);
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _isButtonDisabled
                            ? Colors.grey[300]
                            : const Color(0xFF10B981),
                        foregroundColor: _isButtonDisabled
                            ? Colors.grey[600]
                            : Colors.white,
                      ),
                      child: Text(
                        takenLabel,
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ),
                  ];

                  if (constraints.maxWidth < 400) {
                    return Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox(
                          width: double.infinity,
                          child: buttons[0],
                        ),
                        const SizedBox(height: 8),
                        SizedBox(
                          width: double.infinity,
                          child: buttons[1],
                        ),
                        if (_disabledMessage != null && _isButtonDisabled)
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.orange.withOpacity(0.1),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(
                                  color: Colors.orange.withOpacity(0.3),
                                ),
                              ),
                              child: Row(
                                children: [
                                  const Icon(Icons.info_outline,
                                      size: 16, color: Colors.orange),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      _disabledMessage!,
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.orange[800],
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    );
                  } else {
                    return Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        buttons[0],
                        const SizedBox(width: 8),
                        buttons[1],
                      ],
                    );
                  }
                },
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _recordAdherence({required bool taken}) async {
    if (_activeReminder == null || !mounted) return;

    final reminderId = _activeReminder!['reminder_id']?.toString();
    final prescriptionId = _activeReminder!['prescription_id']?.toString();

    if (reminderId == null || reminderId.isEmpty) {
      if (mounted) _showError('Reminder ID not found');
      return;
    }

    try {
      // Immediately disable buttons in the modal to prevent double taps
      if (mounted) {
        setState(() {
          _isButtonDisabled = true;
        });
      }

      final userResult = await ApiService.getCurrentUser();
      if (userResult['success'] != true || userResult['user'] == null) {
        if (mounted) _showError('Could not get patient information');
        return;
      }

      final user = userResult['user'];
      final patientId = user['patient_id'] ??
          user['patient']?['patient_id'] ??
          user['user_id'];

      if (patientId == null || prescriptionId == null || prescriptionId.isEmpty) {
        if (mounted) {
          _showError(
            'This reminder is not linked to a prescription. Cannot track adherence.',
          );
        }
        return;
      }

      final now = DateTime.now();
      final today =
          '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';

      final result = await ApiService.recordMedicationAdherence(
        prescriptionId: prescriptionId,
        patientId: patientId.toString(),
        adherenceDate: today,
        taken: taken,
        missedReason: taken ? null : 'Not taken',
      );

      if (result['success'] == true) {
        // Notify other parts of the app (e.g. MedicationsScreen) via Socket.IO
        // so they can refresh adherence data in real time.
        try {
          SocketService.socket?.emit('medicationAdherenceUpdated', {
            'patient_id': patientId.toString(),
            'prescription_id': prescriptionId,
            'taken': taken,
            'adherence_date': today,
          });
        } catch (_) {
          // If emit fails, it's non-fatal; UI will still update on manual refresh.
        }

        if (mounted) {
          _showSuccess(
            taken
                ? '✅ Medication marked as taken!'
                : '⚠️ Medication marked as missed.',
          );
        }
      } else {
        if (mounted) {
          _showError(
            result['message'] ?? 'Failed to record medication',
          );
        }
      }
    } catch (e) {
      if (mounted) _showError('Error: ${e.toString()}');
    } finally {
      if (mounted) {
        setState(() {
          _activeReminder = null;
        });
      }
    }
  }

  Future<void> _handleTaken() async {
    await _recordAdherence(taken: true);
  }

  Future<void> _handleMissed() async {
    await _recordAdherence(taken: false);
  }

  void _showSuccess(String message) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(message),
          backgroundColor: Colors.green,
          duration: Duration(seconds: 3),
        ),
      );
    }
  }

  void _showError(String message) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(message),
          backgroundColor: Colors.red,
          duration: Duration(seconds: 4),
        ),
      );
    }
  }

  Future<void> _acknowledgeReminder(String reminderId) async {
    try {
      final result = await ApiService.acknowledgeMedicationReminder(reminderId);
      if (result['success'] == true) {
        if (mounted) {
          ScaffoldMessenger.of(context).hideCurrentSnackBar();
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Row(
                children: [
                  Icon(Icons.check_circle, color: Colors.white),
                  SizedBox(width: 8),
                  Text('✅ Reminder acknowledged'),
                ],
              ),
              backgroundColor: Colors.green,
              duration: Duration(seconds: 2),
            ),
          );
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(result['message'] ?? 'Failed to acknowledge reminder'),
              backgroundColor: Colors.red,
              duration: Duration(seconds: 3),
            ),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error: ${e.toString()}'),
            backgroundColor: Colors.red,
            duration: Duration(seconds: 3),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return widget.child;
  }
}
