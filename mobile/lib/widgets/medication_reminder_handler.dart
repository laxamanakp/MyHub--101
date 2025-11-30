import 'package:flutter/material.dart';
import '../services/socket_service.dart';
import '../services/api_service.dart';
import '../services/notification_service.dart';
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
  Map<String, dynamic>? _activeReminder;

  @override
  void initState() {
    super.initState();
    _initializeNotifications();
    _setupSocketListeners();
  }

  Future<void> _initializeNotifications() async {
    await _notificationService.initialize();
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
    final medicationName = reminderData['medication_name']?.toString() ?? 'Medication';
    final dosage = reminderData['dosage']?.toString() ?? '';
    final soundPreference = reminderData['sound_preference']?.toString() ?? 'default';
    final specialInstructions = reminderData['special_instructions']?.toString();

    // Play alarm sound
    await _notificationService.playAlarmSound(soundPreference);

    // Store active reminder
    setState(() {
      _activeReminder = {
        'reminder_id': reminderId,
        'medication_name': medicationName,
        'dosage': dosage,
        'special_instructions': specialInstructions,
        'prescription_id': reminderData['prescription_id']?.toString(),
      };
    });

    // Show modal dialog
    if (mounted) {
      _showMedicationReminderModal();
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
            contentPadding: EdgeInsets.fromLTRB(24, 20, 24, 16),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
            ),
            title: Row(
              children: [
                Icon(Icons.medication, color: Color(0xFFA31D1D), size: 28),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '💊 Medication Reminder',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF1A1A1A),
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Time to take your medication!',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF1A1A1A),
                    ),
                  ),
                  SizedBox(height: 16),
                  Container(
                    padding: EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Color(0xFFA31D1D).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _activeReminder!['medication_name'] ?? 'Medication',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFFA31D1D),
                          ),
                        ),
                        if (_activeReminder!['dosage'] != null && _activeReminder!['dosage'].toString().isNotEmpty) ...[
                          SizedBox(height: 8),
                          Text(
                            'Dosage: ${_activeReminder!['dosage']}',
                            style: TextStyle(
                              fontSize: 14,
                              color: Colors.grey[700],
                            ),
                          ),
                        ],
                        if (_activeReminder!['special_instructions'] != null && 
                            _activeReminder!['special_instructions'].toString().isNotEmpty) ...[
                          SizedBox(height: 12),
                          Container(
                            padding: EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: Colors.orange.withOpacity(0.1),
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: Colors.orange.withOpacity(0.3)),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Icon(Icons.info_outline, size: 18, color: Colors.orange),
                                SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    _activeReminder!['special_instructions'].toString(),
                                    style: TextStyle(
                                      fontSize: 13,
                                      color: Colors.orange[800],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              // Wrap buttons in a column for smaller screens
              LayoutBuilder(
                builder: (context, constraints) {
                  if (constraints.maxWidth < 400) {
                    // Stack buttons vertically on small screens
                    return Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        // Missed button
                        SizedBox(
                          width: double.infinity,
                          child: TextButton(
                            onPressed: () async {
                              await _notificationService.stopAlarmSound();
                              if (mounted) Navigator.of(context).pop();
                              await _handleMissed();
                            },
                            style: TextButton.styleFrom(
                              foregroundColor: Colors.orange,
                              padding: EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.close, size: 20),
                                SizedBox(width: 8),
                                Text('Missed', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                              ],
                            ),
                          ),
                        ),
                        SizedBox(height: 8),
                        // Taken button
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton(
                            onPressed: () async {
                              await _notificationService.stopAlarmSound();
                              if (mounted) Navigator.of(context).pop();
                              await _handleTaken();
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Color(0xFF10B981),
                              foregroundColor: Colors.white,
                              padding: EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(8),
                              ),
                            ),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.check_circle, size: 20),
                                SizedBox(width: 8),
                                Text('Taken', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                              ],
                            ),
                          ),
                        ),
                      ],
                    );
                  } else {
                    // Show buttons horizontally on larger screens
                    return Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        // Missed button
                        Flexible(
                          child: TextButton(
                            onPressed: () async {
                              await _notificationService.stopAlarmSound();
                              if (mounted) Navigator.of(context).pop();
                              await _handleMissed();
                            },
                            style: TextButton.styleFrom(
                              foregroundColor: Colors.orange,
                              padding: EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.close, size: 18),
                                SizedBox(width: 6),
                                Flexible(
                                  child: Text(
                                    'Missed',
                                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        SizedBox(width: 8),
                        // Taken button
                        Flexible(
                          child: ElevatedButton(
                            onPressed: () async {
                              await _notificationService.stopAlarmSound();
                              if (mounted) Navigator.of(context).pop();
                              await _handleTaken();
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Color(0xFF10B981),
                              foregroundColor: Colors.white,
                              padding: EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(8),
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.check_circle, size: 18),
                                SizedBox(width: 6),
                                Flexible(
                                  child: Text(
                                    'Taken',
                                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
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

  Future<void> _handleTaken() async {
    if (_activeReminder == null || !mounted) return;

    final reminderId = _activeReminder!['reminder_id']?.toString();
    final prescriptionId = _activeReminder!['prescription_id']?.toString();

    if (reminderId == null || reminderId.isEmpty) {
      if (mounted) _showError('Reminder ID not found');
      return;
    }

    // Get patient ID from current user
    try {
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
        if (mounted) _showError('This reminder is not linked to a prescription. Cannot track adherence.');
        return;
      }

      // Record adherence
      final now = DateTime.now();
      final today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';

      final result = await ApiService.recordMedicationAdherence(
        prescriptionId: prescriptionId,
        patientId: patientId.toString(),
        adherenceDate: today,
        taken: true,
        missedReason: null,
      );

      if (result['success'] == true) {
        if (mounted) _showSuccess('✅ Medication marked as taken!');
      } else {
        if (mounted) _showError(result['message'] ?? 'Failed to record medication');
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

  Future<void> _handleMissed() async {
    if (_activeReminder == null || !mounted) return;

    final reminderId = _activeReminder!['reminder_id']?.toString();
    final prescriptionId = _activeReminder!['prescription_id']?.toString();

    if (reminderId == null || reminderId.isEmpty) {
      if (mounted) _showError('Reminder ID not found');
      return;
    }

    // Get patient ID from current user
    try {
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
        if (mounted) _showError('This reminder is not linked to a prescription. Cannot track adherence.');
        return;
      }

      // Record adherence as missed
      final now = DateTime.now();
      final today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';

      final result = await ApiService.recordMedicationAdherence(
        prescriptionId: prescriptionId,
        patientId: patientId.toString(),
        adherenceDate: today,
        taken: false,
        missedReason: 'Not taken',
      );

      if (result['success'] == true) {
        if (mounted) _showSuccess('⚠️ Medication marked as missed.');
      } else {
        if (mounted) _showError(result['message'] ?? 'Failed to record medication');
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
