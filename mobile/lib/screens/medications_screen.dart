import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../services/api_service.dart';
import '../services/socket_service.dart';
import '../services/notification_service.dart';
import 'dart:async';

class MedicationsScreen extends StatefulWidget {
  const MedicationsScreen({Key? key}) : super(key: key);

  @override
  State<MedicationsScreen> createState() => _MedicationsScreenState();
}

class _MedicationsScreenState extends State<MedicationsScreen> with SingleTickerProviderStateMixin {
  // Tab controller
  late TabController _tabController;
  
  // Reminders state
  List<dynamic> _reminders = [];
  List<dynamic> _adherenceRecords = [];
  bool _isLoading = true;
  double _adherenceRate = 0.0;
  String? _patientId;
  Map<String, dynamic> _adherenceSummary = {};
  bool _isMarking = false;
  // Track prescriptions that have been handled (taken or missed) today in-memory
  Set<String> _handledTodayPrescriptionIds = {};
  // Track whether today's handled prescription was taken (true) or missed (false)
  Map<String, bool> _handledTodayStatus = {};
  List<dynamic> _prescriptions = [];
  List<dynamic> _prescribedMedications = [];
  
  // Prescription items cache: prescription_id -> prescription data with items
  Map<String, Map<String, dynamic>> _prescriptionItemsCache = {};
  
  // Refill requests state
  List<dynamic> _myMedications = [];
  List<dynamic> _refillRequests = [];
  List<dynamic> _facilities = [];
  List<dynamic> _dispenseEvents = [];
  String _searchTerm = '';
  Map<String, dynamic>? _selectedMedication;
  Map<String, dynamic>? _selectedDispenseEvent;
  Map<String, dynamic>? _editingReminder;
  
  // Refill form
  final _refillFormKey = GlobalKey<FormState>();
  late final TextEditingController _quantityController;
  late final TextEditingController _remainingPillsController;
  late final TextEditingController _pillsPerDayController;
  late final TextEditingController _patientNotesController;
  late final TextEditingController _kulangExplanationController;
  String _selectedUnit = 'tablets';
  String? _selectedFacilityId;
  DateTime? _preferredPickupDate;
  TimeOfDay? _preferredPickupTime;
  
  // Form controllers
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _medicationNameController;
  late final TextEditingController _dosageController;
  late final TextEditingController _specialInstructionsController;
  String _selectedFrequency = 'daily';
  TimeOfDay _selectedTime = const TimeOfDay(hour: 9, minute: 0);
  String _selectedSoundPreference = 'default';
  bool _isActive = true;
  bool _browserNotifications = true;
  String? _selectedPrescriptionId;
  String _medicationName = ''; // Track medication name separately for Autocomplete
  
  // Socket.IO
  StreamSubscription? _socketSubscription;
  
  // Track last date checked to detect day changes
  String? _lastCheckedDate;
  
  // Notification service
  final NotificationService _notificationService = NotificationService();
  
  // Track if controllers are disposed
  bool _controllersDisposed = false;

  @override
  void initState() {
    super.initState();
    // Initialize controllers
    _quantityController = TextEditingController();
    _remainingPillsController = TextEditingController();
    _pillsPerDayController = TextEditingController();
    _patientNotesController = TextEditingController();
    _kulangExplanationController = TextEditingController();
    _medicationNameController = TextEditingController();
    _dosageController = TextEditingController();
    _specialInstructionsController = TextEditingController();
    
    _tabController = TabController(length: 2, vsync: this);
    _tabController.addListener(() {
      if (mounted && _tabController.indexIsChanging) {
        setState(() {});
      }
    });
    _initializeData();
    _initializeSocket();
    _checkDayChange();
  }
  
  // Check if day has changed and reload data if needed
  void _checkDayChange() {
    final now = DateTime.now();
    final today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    
    if (_lastCheckedDate != null && _lastCheckedDate != today) {
      // Day has changed, reset local handled state and reload adherence data
      _handledTodayPrescriptionIds.clear();
      _handledTodayStatus.clear();
      _loadAdherenceData();
      // Reschedule notifications for the new day
      _scheduleNotifications(_reminders);
    }
    _lastCheckedDate = today;
    
    // Check again in 1 minute (to catch day changes)
    Future.delayed(const Duration(minutes: 1), () {
      if (mounted) {
        _checkDayChange();
      }
    });
  }
  
  // Schedule local notifications for medication reminders
  Future<void> _scheduleNotifications(List<dynamic> reminders) async {
    await _notificationService.initialize();
    
    // Cancel all existing notifications first
    await _notificationService.cancelAllNotifications();
    
    final now = DateTime.now();
    
    for (var reminder in reminders) {
      // Only schedule active reminders
      if (reminder['active'] != true && reminder['active'] != 1) continue;
      
      final reminderId = reminder['reminder_id']?.toString();
      if (reminderId == null || reminderId.isEmpty) continue;
      
      final reminderTime = reminder['reminder_time']?.toString() ?? '09:00:00';
      final medicationName = reminder['medication_name']?.toString() ?? 'Medication';
      final dosage = reminder['dosage']?.toString() ?? '';
      final soundPreference = reminder['sound_preference']?.toString() ?? 'default';
      final specialInstructions = reminder['special_instructions']?.toString();
      
      // Parse reminder time (HH:MM:SS or HH:MM)
      final timeParts = reminderTime.split(':');
      if (timeParts.length < 2) continue;
      
      final hour = int.tryParse(timeParts[0]) ?? 9;
      final minute = int.tryParse(timeParts[1]) ?? 0;
      
      // Calculate scheduled time for today
      var scheduledTime = DateTime(now.year, now.month, now.day, hour, minute);
      
      // If the time has already passed today, schedule for tomorrow
      if (scheduledTime.isBefore(now)) {
        scheduledTime = scheduledTime.add(const Duration(days: 1));
      }
      
      // Get notification ID
      final notificationId = _notificationService.getNotificationId(reminderId);
      
      // Get prescription ID if available
      final prescriptionId = reminder['prescription_id']?.toString();
      
      // Schedule notification
      await _notificationService.scheduleMedicationReminder(
        id: notificationId,
        medicationName: medicationName,
        dosage: dosage,
        scheduledTime: scheduledTime,
        soundPreference: soundPreference,
        specialInstructions: specialInstructions,
        reminderId: reminderId,
        prescriptionId: prescriptionId,
      );
    }
  }
  
  Widget _buildRefillRequestsTab() {
    // Load data when tab is shown
    if (_tabController.index == 1 && _myMedications.isEmpty && !_isLoading) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _loadMyMedications();
        _loadRefillRequests();
        _loadFacilities();
      });
    }
    
    return RefreshIndicator(
      onRefresh: () async {
        await _loadMyMedications();
        await _loadRefillRequests();
        await _loadFacilities();
      },
      color: Color(0xFFA31D1D),
      child: ListView(
        padding: EdgeInsets.all(20),
        children: [
          // Search bar
          TextField(
            decoration: InputDecoration(
              hintText: 'Search medications or facilities...',
              prefixIcon: Icon(Icons.search),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(8),
              ),
            ),
            onChanged: (value) {
              setState(() {
                _searchTerm = value;
              });
            },
          ),
          SizedBox(height: 20),
          
          // My Medications
          Text(
            'My Medications',
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w600,
              color: Color(0xFFA31D1D),
            ),
          ),
          SizedBox(height: 12),
          _buildMedicationsList(),
          SizedBox(height: 30),
          
          // Refill Requests Header
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'My Refill Requests',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFFA31D1D),
                ),
              ),
              TextButton.icon(
                onPressed: _openDispenseEventsModal,
                icon: Icon(Icons.medication, size: 18),
                label: Text('Select from Dispense Events'),
                style: TextButton.styleFrom(
                  foregroundColor: Color(0xFF17a2b8),
                ),
              ),
            ],
          ),
          SizedBox(height: 12),
          _buildRefillRequestsList(),
        ],
      ),
    );
  }

  Widget _buildMedicationsList() {
    final filtered = _myMedications.where((med) {
      if (_searchTerm.isEmpty) return true;
      // Safely access map values
      final medMap = Map<String, dynamic>.from(med as Map);
      final name = medMap['medication_name']?.toString().toLowerCase() ?? '';
      final generic = medMap['generic_name']?.toString().toLowerCase() ?? '';
      final strength = medMap['strength']?.toString().toLowerCase() ?? '';
      final search = _searchTerm.toLowerCase();
      return name.contains(search) || generic.contains(search) || strength.contains(search);
    }).toList();
    
    if (filtered.isEmpty) {
      return Container(
        padding: EdgeInsets.all(40),
        child: Center(
          child: Text(
            'No medications found',
            style: TextStyle(color: Colors.grey[600]),
          ),
        ),
      );
    }
    
    return Column(
      children: filtered.map((med) {
        // Convert to Map<String, dynamic> safely
        final medMap = Map<String, dynamic>.from(med as Map);
        return _buildMedicationCardForRefill(medMap);
      }).toList(),
    );
  }

  Widget _buildMedicationCardForRefill(Map<String, dynamic> medication) {
    return Card(
      margin: EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    medication['medication_name'] ?? 'Unknown',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF1A1A1A),
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                SizedBox(width: 8),
                Flexible(
                  child: ElevatedButton(
                    onPressed: () => _openRefillModal(medication),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Color(0xFFA31D1D),
                      foregroundColor: Colors.white,
                      padding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.medication, size: 16),
                        SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            'Request Refill',
                            style: TextStyle(fontSize: 12),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            if (medication['generic_name'] != null) ...[
              SizedBox(height: 8),
              Text(
                medication['generic_name'],
                style: TextStyle(color: Colors.grey[600], fontSize: 14),
              ),
            ],
            if (medication['strength'] != null || medication['form'] != null) ...[
              SizedBox(height: 8),
              Text(
                '${medication['strength'] ?? ''} ${medication['form'] ?? ''}',
                style: TextStyle(color: Colors.grey[600], fontSize: 14),
              ),
            ],
            if (medication['estimated_remaining_pills'] != null) ...[
              SizedBox(height: 8),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: (medication['estimated_remaining_pills'] <= 10 
                      ? Colors.red 
                      : Colors.green).withOpacity(0.1),
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Text(
                  '${medication['estimated_remaining_pills']} pills remaining',
                  style: TextStyle(
                    color: medication['estimated_remaining_pills'] <= 10 
                        ? Colors.red 
                        : Colors.green,
                    fontWeight: FontWeight.w600,
                    fontSize: 12,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildRefillRequestsList() {
    final filtered = _refillRequests.where((request) {
      if (_searchTerm.isEmpty) return true;
      // Safely access map values
      final requestMap = Map<String, dynamic>.from(request as Map);
      final name = requestMap['medication_name']?.toString().toLowerCase() ?? '';
      final facility = requestMap['facility_name']?.toString().toLowerCase() ?? '';
      final search = _searchTerm.toLowerCase();
      return name.contains(search) || facility.contains(search);
    }).toList();
    
    if (filtered.isEmpty) {
      return Container(
        padding: EdgeInsets.all(40),
        child: Center(
          child: Text(
            'No refill requests found. Click "Request Refill" on your medications to submit a new request.',
            style: TextStyle(color: Colors.grey[600]),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    
    return Column(
      children: filtered.map((request) {
        // Convert to Map<String, dynamic> safely
        final requestMap = Map<String, dynamic>.from(request as Map);
        return _buildRefillRequestCard(requestMap);
      }).toList(),
    );
  }

  Widget _buildRefillRequestCard(Map<String, dynamic> request) {
    final status = request['status']?.toString() ?? 'pending';
    Color statusColor;
    String statusText;
    
    switch (status) {
      case 'pending':
        statusColor = Colors.orange;
        statusText = 'Pending';
        break;
      case 'approved':
        statusColor = Colors.blue;
        statusText = 'Approved';
        break;
      case 'ready':
        statusColor = Colors.green;
        statusText = 'Ready for Pickup';
        break;
      case 'dispensed':
        statusColor = Colors.purple;
        statusText = 'Dispensed';
        break;
      case 'declined':
        statusColor = Colors.red;
        statusText = 'Declined';
        break;
      default:
        statusColor = Colors.grey;
        statusText = status;
    }
    
    return Card(
      margin: EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    request['medication_name'] ?? 'Unknown',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                SizedBox(width: 8),
                Flexible(
                  child: Container(
                    padding: EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: statusColor,
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      statusText,
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ),
              ],
            ),
            SizedBox(height: 12),
            Wrap(
              spacing: 16,
              runSpacing: 8,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.medication, size: 16, color: Colors.grey[600]),
                    SizedBox(width: 4),
                    Text('${request['quantity']} ${request['unit']}'),
                  ],
                ),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.calendar_today, size: 16, color: Colors.grey[600]),
                    SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        () {
                          final dateStr = request['preferred_pickup_date'] != null
                              ? DateTime.parse(request['preferred_pickup_date']).toString().split(' ')[0]
                              : request['pickup_date'] != null
                                  ? DateTime.parse(request['pickup_date']).toString().split(' ')[0]
                                  : null;
                          final timeStr = request['preferred_pickup_time'] != null
                              ? request['preferred_pickup_time'].toString().substring(0, 5) // HH:MM
                              : null;
                          if (dateStr != null && timeStr != null) {
                            return '$dateStr at $timeStr';
                          } else if (dateStr != null) {
                            return dateStr;
                          }
                          return 'N/A';
                        }(),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ],
            ),
            // Display remaining pill count and pill status (Module 4 alignment)
            if (request['remaining_pill_count'] != null) ...[
              SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.medication, size: 16, color: Colors.grey[600]),
                  SizedBox(width: 4),
                  Text(
                    'Remaining: ${request['remaining_pill_count']} pills',
                    style: TextStyle(
                      color: (request['remaining_pill_count'] as int) <= 10 
                          ? Colors.red 
                          : Colors.green,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if (request['pill_status'] != null) ...[
                    SizedBox(width: 12),
                    Builder(
                      builder: (context) {
                        final status = request['pill_status'].toString();
                        Color statusColor;
                        if (status == 'kulang') {
                          statusColor = Colors.red;
                        } else if (status == 'sobra') {
                          statusColor = Colors.orange;
                        } else {
                          statusColor = Colors.green;
                        }
                        return Container(
                          padding: EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: statusColor.withOpacity(0.2),
                            borderRadius: BorderRadius.circular(4),
                            border: Border.all(
                              color: statusColor,
                              width: 1,
                            ),
                          ),
                          child: Text(
                            status.toUpperCase(),
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w600,
                              color: statusColor,
                            ),
                          ),
                        );
                      },
                    ),
                  ],
                  if (request['is_eligible_for_refill'] == true) ...[
                    SizedBox(width: 8),
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.blue.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.check_circle, size: 12, color: Colors.blue),
                          SizedBox(width: 4),
                          Text(
                            'Eligible',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w600,
                              color: Colors.blue,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ],
            if (request['facility_name'] != null) ...[
              SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.location_on, size: 16, color: Colors.grey[600]),
                  SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      request['facility_name'],
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                  ),
                ],
              ),
            ],
            // Display kulang explanation if present (Module 4 requirement)
            if (request['kulang_explanation'] != null && request['kulang_explanation'].toString().isNotEmpty) ...[
              SizedBox(height: 8),
              Container(
                padding: EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.orange.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(4),
                  border: Border.all(color: Colors.orange.withOpacity(0.3)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(Icons.info_outline, size: 16, color: Colors.orange),
                    SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Explanation:',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: Colors.orange[800],
                            ),
                          ),
                          SizedBox(height: 4),
                          Text(
                            request['kulang_explanation'].toString(),
                            style: TextStyle(
                              fontSize: 12,
                              color: Colors.grey[700],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _controllersDisposed = true;
    _tabController.dispose();
    _socketSubscription?.cancel();
    _quantityController.dispose();
    _remainingPillsController.dispose();
    _pillsPerDayController.dispose();
    _patientNotesController.dispose();
    _kulangExplanationController.dispose();
    _medicationNameController.dispose();
    _dosageController.dispose();
    _specialInstructionsController.dispose();
    super.dispose();
  }
  
  Future<void> _initializeSocket() async {
    await SocketService.initialize();
    
    if (_patientId != null) {
      SocketService.joinPatientRoom(_patientId!);
    }
    
    // Listen for medication dispensed event
    SocketService.socket?.on('medicationDispensed', (data) {
      if (data['patient_id']?.toString() == _patientId) {
        if (mounted) {
          _loadReminders();
          if (_tabController.index == 1) {
            _loadMyMedications();
          }
          _showToast('Medication dispensed! Your medications list has been updated.', isError: false);
        }
      }
    });
    
    // Listen for real-time medication adherence updates
    SocketService.socket?.on('medicationAdherenceUpdated', (data) {
      if (data['patient_id']?.toString() == _patientId) {
        if (mounted) {
          // Reload adherence data in real-time
          _loadAdherenceData();
          // Also reload reminders to update the UI
          _loadReminders();
        }
      }
    });
    
    // Listen for refill request created (real-time update)
    SocketService.socket?.on('refillRequestCreated', (data) {
      if (data['patient_id']?.toString() == _patientId) {
        if (mounted) {
          // Refresh refill requests list
          if (_tabController.index == 1) {
            _loadRefillRequests();
          }
          _showToast(data['message'] ?? 'Refill request created successfully', isError: false);
        }
      }
    });
    
    // Listen for refill request updated (approved/declined/ready/dispensed)
    SocketService.socket?.on('refillRequestUpdated', (data) {
      if (data['patient_id']?.toString() == _patientId) {
        if (mounted) {
          // Refresh refill requests list
          if (_tabController.index == 1) {
            _loadRefillRequests();
          }
          
          // Show status-specific message
          String message = data['message'] ?? 'Refill request updated';
          if (data['status'] == 'approved') {
            message = '✅ Your refill request has been approved!';
          } else if (data['status'] == 'declined') {
            message = '❌ Your refill request has been declined';
          } else if (data['status'] == 'ready') {
            message = '📦 Your medication is ready for pickup!';
          } else if (data['status'] == 'dispensed') {
            message = '💊 Your medication has been dispensed';
          }
          
          _showToast(message, isError: data['status'] == 'declined');
        }
      }
    });
  }

  Future<void> _initializeData() async {
    // Load user info first to get patientId (needed for creating reminders)
    await _loadUserInfo();
    // Load data in parallel like dashboard does (reminders and prescriptions don't need patientId)
    await Future.wait([
      _loadReminders(),
      _loadPrescriptions(),
    ]);
    // Load adherence data separately since it needs patientId
    await _loadAdherenceData();
    
    // Initialize socket after patientId is loaded
    if (_patientId != null) {
      await _initializeSocket();
    }
  }
  
  Future<void> _loadPrescriptions() async {
    try {
      // Load prescriptions from API (same as frontend - pass patient_id if available)
      final result = await ApiService.getPrescriptions(patientId: _patientId);
      if (result['success'] == true) {
        final prescriptions = result['data'] ?? [];
        
        if (mounted) {
          setState(() {
            _prescriptions = prescriptions;
            _extractPrescribedMedications();
          });
          
          // Cache prescription items from loaded prescriptions
          for (var prescription in prescriptions) {
            final prescriptionMap = Map<String, dynamic>.from(prescription as Map);
            final prescriptionId = prescriptionMap['prescription_id']?.toString();
            if (prescriptionId != null && prescriptionMap['items'] != null) {
              _prescriptionItemsCache[prescriptionId] = prescriptionMap;
            }
          }
        }
      } else {
        if (mounted) {
          setState(() {
            _prescriptions = [];
            _prescribedMedications = [];
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _prescriptions = [];
          _prescribedMedications = [];
        });
      }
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
  
  // Get prescription item for a specific medication in a prescription
  Map<String, dynamic>? _getPrescriptionItem(String prescriptionId, String medicationName) {
    final prescription = _prescriptionItemsCache[prescriptionId];
    if (prescription == null || prescription['items'] == null) {
      return null;
    }
    
    final items = prescription['items'] as List;
    for (var item in items) {
      final itemMap = Map<String, dynamic>.from(item as Map);
      if (itemMap['medication_name']?.toString().toLowerCase() == medicationName.toLowerCase()) {
        return itemMap;
      }
    }
    return null;
  }
  
  void _extractPrescribedMedications() {
    final medications = <Map<String, dynamic>>[];
    final seen = <String>{};
    
    for (var prescription in _prescriptions) {
      // Safely convert prescription to Map
      final prescriptionMap = Map<String, dynamic>.from(prescription as Map);
      if (prescriptionMap['items'] != null) {
        final items = prescriptionMap['items'] as List;
        for (var item in items) {
          // Safely convert item to Map
          final itemMap = Map<String, dynamic>.from(item as Map);
          final key = '${itemMap['medication_name']}-${itemMap['dosage'] ?? ''}-${itemMap['frequency'] ?? ''}';
          if (!seen.contains(key) && itemMap['medication_name'] != null) {
            seen.add(key);
            medications.add({
              'medication_name': itemMap['medication_name'],
              'dosage': itemMap['dosage'],
              'frequency': itemMap['frequency'],
              'prescription_id': prescriptionMap['prescription_id'],
              'prescription_item_id': itemMap['prescription_item_id'],
            });
          }
        }
      }
    }
    
    if (mounted) {
      setState(() {
        _prescribedMedications = medications;
      });
    }
  }

  Future<void> _loadUserInfo() async {
    try {
      final userResult = await ApiService.getCurrentUser();
      if (userResult['success'] == true && userResult['user'] != null) {
        final user = userResult['user'];
        // Try multiple ways to get patient_id
        final patientId = user['patient_id'] ?? 
                         user['patient']?['patient_id'] ?? 
                         user['user_id'];
        
        setState(() {
          _patientId = patientId?.toString();
        });
      }
    } catch (e) {
      // Error loading user info
    }
  }

  Future<void> _loadReminders() async {
    setState(() => _isLoading = true);
    try {
      // Load reminders from API (same as dashboard - backend will use authenticated user's patient_id from token)
      final remindersResult = await ApiService.getMedicationReminders();
      
      List<dynamic> remindersList = [];
      if (remindersResult['success'] == true) {
        // Handle both 'data' and 'reminders' response formats (for compatibility)
        remindersList = remindersResult['data'] as List? ?? [];
      } else {
        remindersList = [];
      }
      
      // Normalize the reminder data structure (handle 1/0 vs true/false for active and browser_notifications)
      final normalizedReminders = remindersList.map((reminder) {
        return {
          'reminder_id': reminder['reminder_id'] ?? reminder['id'],
          'prescription_id': reminder['prescription_id'],
          'patient_id': reminder['patient_id'] ?? _patientId,
          'medication_name': reminder['medication_name'],
          'dosage': reminder['dosage'],
          'frequency': reminder['frequency'],
          'reminder_time': reminder['reminder_time'] ?? '09:00:00',
          'active': reminder['active'] != null 
              ? (reminder['active'] == 1 || reminder['active'] == true) 
              : true,
          'missed_doses': reminder['missed_doses'] ?? 0,
          'browser_notifications': reminder['browser_notifications'] != null 
              ? (reminder['browser_notifications'] == 1 || reminder['browser_notifications'] == true) 
              : true,
          'sound_preference': reminder['sound_preference'] ?? 'default',
          'special_instructions': reminder['special_instructions'],
          'created_at': reminder['created_at'], // Keep created_at for sorting
        };
      }).toList();
      
      // Sort reminders: active first, then by reminder time, then by created_at (newest first)
      normalizedReminders.sort((a, b) {
        // Active reminders first
        if (a['active'] != b['active']) {
          return a['active'] ? -1 : 1;
        }
        // Then by reminder time (earlier times first)
        final timeA = a['reminder_time']?.toString() ?? '09:00:00';
        final timeB = b['reminder_time']?.toString() ?? '09:00:00';
        if (timeA != timeB) {
          return timeA.compareTo(timeB);
        }
        // Then by created_at (newest first)
        final createdA = a['created_at']?.toString() ?? '';
        final createdB = b['created_at']?.toString() ?? '';
        return createdB.compareTo(createdA);
      });
      
      setState(() {
        _reminders = normalizedReminders;
        _isLoading = false;
      });
      
      // Load prescription items for reminders with prescription_id
      final prescriptionIds = normalizedReminders
          .where((r) => r['prescription_id'] != null)
          .map((r) => r['prescription_id'].toString())
          .toSet()
          .toList();
      
      // Load prescription items in parallel
      await Future.wait(
        prescriptionIds.map((id) => _loadPrescriptionItems(id)),
      );
      
      // Schedule local notifications for active reminders
      _scheduleNotifications(normalizedReminders);
    } catch (e) {
      setState(() {
        _reminders = [];
        _isLoading = false;
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error loading reminders: ${e.toString()}'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  // Calculate and schedule next reminder time based on prescription frequency
  Future<void> _scheduleNextReminder(Map<String, dynamic> reminder) async {
    try {
      final reminderId = reminder['reminder_id']?.toString() ?? 
                        reminder['medication_reminder_id']?.toString();
      
      if (reminderId == null || reminderId.isEmpty) {
        return; // Can't update if no reminder ID
      }

      final prescriptionId = reminder['prescription_id']?.toString();
      final medicationName = reminder['medication_name']?.toString();
      
      // Load prescription items if not cached
      if (prescriptionId != null && prescriptionId.isNotEmpty) {
        await _loadPrescriptionItems(prescriptionId);
      }
      
      // Check if prescription has ended
      if (prescriptionId != null && prescriptionId.isNotEmpty) {
        if (!_isPrescriptionActive(prescriptionId)) {
          // Prescription has ended, don't schedule next reminder
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Row(
                  children: [
                    Icon(Icons.info_outline, color: Colors.white, size: 18),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Prescription has ended. No more reminders will be scheduled.',
                        style: TextStyle(fontSize: 13),
                      ),
                    ),
                  ],
                ),
                backgroundColor: Colors.orange,
                duration: const Duration(seconds: 3),
              ),
            );
          }
          return;
        }
      }
      
      // Get prescription item for this medication
      Map<String, dynamic>? prescriptionItem;
      if (prescriptionId != null && prescriptionId.isNotEmpty && medicationName != null) {
        prescriptionItem = _getPrescriptionItem(prescriptionId, medicationName);
      }
      
      // Use frequency from prescription item if available, otherwise use reminder frequency
      final frequency = prescriptionItem?['frequency']?.toString().toLowerCase() ?? 
                       reminder['frequency']?.toString().toLowerCase() ?? 
                       'once daily';
      final currentReminderTime = reminder['reminder_time']?.toString() ?? '09:00:00';
      
      // Parse current reminder time
      final timeParts = currentReminderTime.split(':');
      if (timeParts.length < 2) return;
      
      final currentHour = int.tryParse(timeParts[0]) ?? 9;
      final currentMinute = int.tryParse(timeParts[1]) ?? 0;
      final currentTime = TimeOfDay(hour: currentHour, minute: currentMinute);
      final now = DateTime.now();
      final currentDateTime = DateTime(now.year, now.month, now.day, currentHour, currentMinute);
      
      // Calculate next reminder time based on frequency
      DateTime nextDateTime;
      TimeOfDay nextTime;
      
      if (frequency.contains('twice daily') || frequency.contains('twice a day') || frequency.contains('bid')) {
        // Twice daily: next dose in 12 hours
        nextDateTime = currentDateTime.add(const Duration(hours: 12));
        // If next time is in the past, schedule for tomorrow at same time
        if (nextDateTime.isBefore(now)) {
          nextDateTime = currentDateTime.add(const Duration(days: 1));
        }
        nextTime = TimeOfDay(hour: nextDateTime.hour, minute: nextDateTime.minute);
      } else if (frequency.contains('three times') || frequency.contains('tid')) {
        // Three times daily: next dose in 8 hours
        nextDateTime = currentDateTime.add(const Duration(hours: 8));
        if (nextDateTime.isBefore(now)) {
          nextDateTime = currentDateTime.add(const Duration(days: 1));
          nextTime = currentTime;
        } else {
          nextTime = TimeOfDay(hour: nextDateTime.hour, minute: nextDateTime.minute);
        }
      } else if (frequency.contains('four times') || frequency.contains('qid')) {
        // Four times daily: next dose in 6 hours
        nextDateTime = currentDateTime.add(const Duration(hours: 6));
        if (nextDateTime.isBefore(now)) {
          nextDateTime = currentDateTime.add(const Duration(days: 1));
          nextTime = currentTime;
        } else {
          nextTime = TimeOfDay(hour: nextDateTime.hour, minute: nextDateTime.minute);
        }
      } else if (frequency.contains('every 12 hours')) {
        // Every 12 hours: next dose in 12 hours
        nextDateTime = currentDateTime.add(const Duration(hours: 12));
        if (nextDateTime.isBefore(now)) {
          nextDateTime = currentDateTime.add(const Duration(days: 1));
        }
        nextTime = TimeOfDay(hour: nextDateTime.hour, minute: nextDateTime.minute);
      } else if (frequency.contains('every 8 hours')) {
        // Every 8 hours: next dose in 8 hours
        nextDateTime = currentDateTime.add(const Duration(hours: 8));
        if (nextDateTime.isBefore(now)) {
          nextDateTime = currentDateTime.add(const Duration(days: 1));
          nextTime = currentTime;
        } else {
          nextTime = TimeOfDay(hour: nextDateTime.hour, minute: nextDateTime.minute);
        }
      } else if (frequency.contains('every 6 hours')) {
        // Every 6 hours: next dose in 6 hours
        nextDateTime = currentDateTime.add(const Duration(hours: 6));
        if (nextDateTime.isBefore(now)) {
          nextDateTime = currentDateTime.add(const Duration(days: 1));
          nextTime = currentTime;
        } else {
          nextTime = TimeOfDay(hour: nextDateTime.hour, minute: nextDateTime.minute);
        }
      } else {
        // Once daily or default: next reminder tomorrow at same time
        nextDateTime = currentDateTime.add(const Duration(days: 1));
        nextTime = currentTime;
      }
      
      // Format next time as HH:MM:SS
      final nextTimeStr = '${nextTime.hour.toString().padLeft(2, '0')}:${nextTime.minute.toString().padLeft(2, '0')}:00';
      
      // Update the reminder with new time
      final updateResult = await ApiService.updateMedicationReminder(
        reminderId,
        {
          'reminder_time': nextTimeStr,
          'active': reminder['active'] ?? true,
        },
      );
      
      if (updateResult['success'] == true && mounted) {
        // Show notification about next reminder (will be shown after main toast)
        Future.delayed(const Duration(seconds: 3), () {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Row(
                  children: [
                    Icon(Icons.schedule, color: Colors.white, size: 18),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Next reminder scheduled: ${_formatTime12Hour(nextTime)}',
                        style: TextStyle(fontSize: 13),
                      ),
                    ),
                  ],
                ),
                backgroundColor: Colors.blue,
                duration: const Duration(seconds: 2),
              ),
            );
          }
        });
      }
    } catch (e) {
      // Silently fail - don't interrupt the user flow
      print('Error scheduling next reminder: $e');
    }
  }

  // Check if prescription is still active (not expired)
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
  
  // Get next reminder time based on prescription items frequency
  DateTime? _getNextReminderTime(Map<String, dynamic> reminder, Map<String, dynamic>? prescriptionItem) {
    final prescriptionId = reminder['prescription_id']?.toString();
    if (prescriptionId == null || prescriptionId.isEmpty) {
      return null; // No prescription, can't calculate
    }
    
    // Check if prescription is still active
    if (!_isPrescriptionActive(prescriptionId)) {
      return null; // Prescription has ended
    }
    
    // Get frequency from prescription item if available, otherwise use reminder frequency
    final frequency = prescriptionItem?['frequency']?.toString().toLowerCase() ?? 
                     reminder['frequency']?.toString().toLowerCase() ?? 
                     'once daily';
    
    // Get current reminder time
    final reminderTimeStr = reminder['reminder_time']?.toString() ?? '09:00:00';
    final timeParts = reminderTimeStr.split(':');
    if (timeParts.length < 2) return null;
    
    final hour = int.tryParse(timeParts[0]) ?? 9;
    final minute = int.tryParse(timeParts[1]) ?? 0;
    
    final now = DateTime.now();
    final currentReminderTime = DateTime(now.year, now.month, now.day, hour, minute);
    
    // Get last taken time from adherence records
    DateTime? lastTakenTime;
    if (prescriptionId.isNotEmpty) {
      final today = DateTime.now();
      final todayStr = '${today.year}-${today.month.toString().padLeft(2, '0')}-${today.day.toString().padLeft(2, '0')}';
      
      // Find most recent taken record
      final takenRecords = _adherenceRecords.where((record) {
        return record['prescription_id']?.toString() == prescriptionId &&
               (record['taken'] == true || record['taken'] == 1) &&
               record['adherence_date'] != null;
      }).toList();
      
      if (takenRecords.isNotEmpty) {
        // Sort by date descending
        takenRecords.sort((a, b) {
          final dateA = a['adherence_date']?.toString() ?? '';
          final dateB = b['adherence_date']?.toString() ?? '';
          return dateB.compareTo(dateA);
        });
        
        final lastRecord = takenRecords.first;
        try {
          final lastDateStr = lastRecord['adherence_date']?.toString();
          if (lastDateStr != null) {
            final lastDate = DateTime.parse(lastDateStr);
            // Use reminder time for that day
            lastTakenTime = DateTime(lastDate.year, lastDate.month, lastDate.day, hour, minute);
          }
        } catch (e) {
          // Error parsing date
        }
      }
    }
    
    // Calculate next reminder time based on frequency
    DateTime nextReminderTime;
    
    if (frequency.contains('twice daily') || frequency.contains('twice a day') || frequency.contains('bid')) {
      // Twice daily: next dose in 12 hours
      final baseTime = lastTakenTime ?? currentReminderTime;
      nextReminderTime = baseTime.add(const Duration(hours: 12));
      
      // If next time is in the past, schedule for tomorrow at same time
      if (nextReminderTime.isBefore(now)) {
        nextReminderTime = currentReminderTime.add(const Duration(days: 1));
      }
    } else if (frequency.contains('three times') || frequency.contains('tid')) {
      // Three times daily: next dose in 8 hours
      final baseTime = lastTakenTime ?? currentReminderTime;
      nextReminderTime = baseTime.add(const Duration(hours: 8));
      
      if (nextReminderTime.isBefore(now)) {
        nextReminderTime = currentReminderTime.add(const Duration(days: 1));
      }
    } else if (frequency.contains('four times') || frequency.contains('qid')) {
      // Four times daily: next dose in 6 hours
      final baseTime = lastTakenTime ?? currentReminderTime;
      nextReminderTime = baseTime.add(const Duration(hours: 6));
      
      if (nextReminderTime.isBefore(now)) {
        nextReminderTime = currentReminderTime.add(const Duration(days: 1));
      }
    } else if (frequency.contains('every 12 hours')) {
      final baseTime = lastTakenTime ?? currentReminderTime;
      nextReminderTime = baseTime.add(const Duration(hours: 12));
      
      if (nextReminderTime.isBefore(now)) {
        nextReminderTime = currentReminderTime.add(const Duration(days: 1));
      }
    } else if (frequency.contains('every 8 hours')) {
      final baseTime = lastTakenTime ?? currentReminderTime;
      nextReminderTime = baseTime.add(const Duration(hours: 8));
      
      if (nextReminderTime.isBefore(now)) {
        nextReminderTime = currentReminderTime.add(const Duration(days: 1));
      }
    } else if (frequency.contains('every 6 hours')) {
      final baseTime = lastTakenTime ?? currentReminderTime;
      nextReminderTime = baseTime.add(const Duration(hours: 6));
      
      if (nextReminderTime.isBefore(now)) {
        nextReminderTime = currentReminderTime.add(const Duration(days: 1));
      }
    } else {
      // Once daily or default: next reminder tomorrow at same time
      nextReminderTime = currentReminderTime.add(const Duration(days: 1));
    }
    
    return nextReminderTime;
  }

  Future<void> _loadAdherenceData() async {
    // Get patientId first if not set
    if (_patientId == null) {
      await _loadUserInfo();
    }
    
    if (_patientId == null) {
      setState(() {
        _adherenceRecords = [];
        _adherenceSummary = {};
        _adherenceRate = 0.0;
      });
      return;
    }

    try {
      // Load adherence records from API using general endpoint with patient_id query param (same as backend route)
      final result = await ApiService.getMedicationAdherence(patientId: _patientId);
      
      if (result['success'] == true) {
        final records = result['data'] ?? [];
        final summary = result['summary'] ?? {};

        // Rebuild today's handled prescription state from records,
        // but keep anything we've already marked locally to avoid
        // brief re-enabling due to backend/read timing.
        final now = DateTime.now();
        final todayStr =
            '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
        final handledSet = <String>{..._handledTodayPrescriptionIds};
        final handledStatus = <String, bool>{..._handledTodayStatus};
        for (var record in records) {
          final map = Map<String, dynamic>.from(record as Map);
          final pid = map['prescription_id']?.toString();
          final rawDate = map['adherence_date']?.toString() ?? '';
          final recDateOnly = rawDate.split(' ').first;
          if (pid != null && pid.isNotEmpty && recDateOnly == todayStr) {
            handledSet.add(pid);
            final takenVal = map['taken'];
            final isTaken = takenVal == true || takenVal == 1;
            handledStatus[pid] = isTaken;
          }
        }
        
        setState(() {
          _adherenceRecords = records;
          _adherenceSummary = summary;
          _handledTodayPrescriptionIds = handledSet;
          _handledTodayStatus = handledStatus;
          // Handle both number and string formats for adherence percentage
          final adherenceValue = summary['overall_adherence_percentage'];
          if (adherenceValue != null) {
            _adherenceRate = adherenceValue is num 
                ? adherenceValue.toDouble() 
                : double.tryParse(adherenceValue.toString()) ?? 0.0;
          } else {
            _adherenceRate = 0.0;
          }
        });
      } else {
        setState(() {
          _adherenceRecords = [];
          _adherenceSummary = {};
          _adherenceRate = 0.0;
        });
      }
    } catch (e) {
      setState(() {
        _adherenceRecords = [];
        _adherenceSummary = {};
        _adherenceRate = 0.0;
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error loading adherence data: ${e.toString()}'),
            backgroundColor: Colors.orange,
            duration: const Duration(seconds: 2),
          ),
        );
      }
    }
  }

  Future<void> _markAsTaken(Map<String, dynamic> reminder, bool taken) async {
    if (_patientId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Patient ID not found. Please login again.'),
          backgroundColor: Colors.red,
        ),
      );
      return;
    }

    final prescriptionId = reminder['prescription_id']?.toString();
    if (prescriptionId == null || prescriptionId.isEmpty) {
      // For reminders without prescription_id, we can't record adherence
      // This happens when reminders are created manually without linking to a prescription
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('This reminder is not linked to a prescription. Please link it to a prescription to track adherence.'),
          backgroundColor: Colors.orange,
          duration: Duration(seconds: 3),
        ),
      );
      return;
    }

    setState(() => _isMarking = true);

    try {
      final now = DateTime.now();
      final today = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
      
      // Ensure taken is a boolean (not int)
      final takenBool = taken == true || taken == 1;
      
      final result = await ApiService.recordMedicationAdherence(
        prescriptionId: prescriptionId,
        patientId: _patientId!,
        adherenceDate: today,
        taken: takenBool,
        missedReason: takenBool ? null : 'Not taken',
      );

      if (result['success'] == true) {
        // Mark this prescription as handled for today in-memory immediately,
        // so buttons stay disabled even before the next reload arrives.
        if (prescriptionId != null && prescriptionId.isNotEmpty) {
          setState(() {
            _handledTodayPrescriptionIds.add(prescriptionId);
            _handledTodayStatus[prescriptionId] = takenBool;
          });
        }

        // If medication was taken, calculate and schedule next reminder based on frequency
        if (takenBool) {
          await _scheduleNextReminder(reminder);
        }
        
        // Update last checked date
        final now = DateTime.now();
        _lastCheckedDate = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
        
        // Reload data to reflect changes - wait for both to complete
        await Future.wait([
          _loadReminders(),
          _loadAdherenceData(),
        ]);

        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Row(
                children: [
                  Icon(
                    takenBool ? Icons.check_circle : Icons.warning,
                    color: Colors.white,
                  ),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      takenBool 
                          ? '✅ Medication marked as taken! Next reminder scheduled based on frequency.' 
                          : '⚠️ Medication marked as missed. Records updated successfully.',
                    ),
                  ),
                ],
              ),
              backgroundColor: takenBool ? const Color(0xFF10B981) : Colors.orange,
              duration: const Duration(seconds: 3),
            ),
          );
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Row(
                children: [
                  Icon(Icons.error_outline, color: Colors.white),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      result['message'] ?? 'Failed to record adherence. Please check your connection and try again.',
                    ),
                  ),
                ],
              ),
              backgroundColor: Colors.red,
              duration: const Duration(seconds: 4),
              action: SnackBarAction(
                label: 'Retry',
                textColor: Colors.white,
                onPressed: () {
                  _markAsTaken(reminder, taken);
                },
              ),
            ),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                Icon(Icons.error_outline, color: Colors.white),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Connection error: ${e.toString()}\n\nPlease check:\n1. Your internet connection\n2. Backend server is running\n3. Database connection is active',
                  ),
                ),
              ],
            ),
            backgroundColor: Colors.red,
            duration: const Duration(seconds: 5),
            action: SnackBarAction(
              label: 'Retry',
              textColor: Colors.white,
              onPressed: () {
                _markAsTaken(reminder, taken);
              },
            ),
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isMarking = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(
          'Medications',
          style: TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.w600,
            color: Color(0xFF1A1A1A),
            letterSpacing: -0.5,
          ),
        ),
        backgroundColor: Colors.white,
        elevation: 0,
        bottom: TabBar(
          controller: _tabController,
          labelColor: Color(0xFFA31D1D),
          unselectedLabelColor: Colors.grey[600],
          indicatorColor: Color(0xFFA31D1D),
          tabs: const [
            Tab(text: 'Reminders', icon: Icon(Icons.notifications_outlined)),
            Tab(text: 'Refill Requests', icon: Icon(Icons.medication_outlined)),
          ],
        ),
        iconTheme: IconThemeData(color: Color(0xFF1A1A1A)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              if (_tabController.index == 0) {
                _loadReminders();
                _loadAdherenceData();
              } else {
                _loadMyMedications();
                _loadRefillRequests();
                _loadFacilities();
              }
            },
            tooltip: 'Refresh',
          ),
        ],
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          // Reminders Tab
          _isLoading
              ? Center(
                  child: CircularProgressIndicator(
                    valueColor: AlwaysStoppedAnimation<Color>(Color(0xFFA31D1D)),
                  ),
                )
              : _reminders.isEmpty
                  ? _buildEmptyState()
                  : RefreshIndicator(
                      onRefresh: () async {
                        await _loadReminders();
                        await _loadAdherenceData();
                      },
                      color: Color(0xFFA31D1D),
                      child: ListView(
                        padding: EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                        children: [
                          _buildAdherenceCard(),
                          SizedBox(height: 20),
                          ..._reminders
                              .where((r) => r['active'] != false)
                              .map<Widget>((reminder) => _buildMedicationCard(reminder)),
                        ],
                      ),
                    ),
          // Refill Requests Tab
          _buildRefillRequestsTab(),
        ],
      ),
      floatingActionButton: _tabController.index == 0
          ? FloatingActionButton(
              heroTag: "medications_fab",
              onPressed: () => _showAddReminderModal(),
              backgroundColor: Color(0xFFA31D1D),
              elevation: 2,
              child: Icon(Icons.add, color: Colors.white),
            )
          : null,
    );
  }
  
  // Modals
  Widget _buildRefillRequestModal() {
    if (_selectedMedication == null) return SizedBox.shrink();
    
    return StatefulBuilder(
      builder: (BuildContext context, StateSetter setModalState) {
        return Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(context).size.height * 0.9,
          ),
          child: Form(
            key: _refillFormKey,
            child: Column(
              children: [
                // Handle bar
                Container(
                  margin: EdgeInsets.only(top: 12),
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.grey[300],
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
                
                // Header
                Padding(
                  padding: EdgeInsets.all(20),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Request Medication Refill',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFF1A1A1A),
                        ),
                      ),
                      IconButton(
                        icon: Icon(Icons.close),
                        onPressed: _closeRefillModal,
                      ),
                    ],
                  ),
                ),
                Divider(height: 1),
                
                // Form content
                Expanded(
                  child: ListView(
                    padding: EdgeInsets.all(20),
                    children: [
                  // Medication name (read-only)
                  TextFormField(
                    initialValue: _selectedMedication!['medication_name'],
                    readOnly: true,
                    decoration: InputDecoration(
                      labelText: 'Medication *',
                      filled: true,
                      fillColor: Colors.grey[100],
                    ),
                  ),
                  SizedBox(height: 16),
                  
                  // Remaining pill count
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _remainingPillsController,
                          decoration: InputDecoration(
                            labelText: 'Remaining Pill Count *',
                            hintText: 'e.g., 8',
                          ),
                          keyboardType: TextInputType.number,
                          validator: (value) {
                            if (value == null || value.isEmpty) {
                              return 'Please enter remaining pill count';
                            }
                            final num = int.tryParse(value);
                            if (num == null || num < 0) {
                              return 'Must be a valid number';
                            }
                            return null;
                          },
                        ),
                      ),
                      if (_selectedMedication!['prescription']?['prescription_id'] != null &&
                          _selectedMedication!['medication_id'] != null)
                        Padding(
                          padding: EdgeInsets.only(left: 8, top: 16),
                          child: ElevatedButton(
                            onPressed: () => _calculateRemainingPills(
                              _selectedMedication!['medication_id'],
                              _selectedMedication!['prescription']?['prescription_id'],
                            ),
                            child: Text('Fetch'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Color(0xFF17a2b8),
                              foregroundColor: Colors.white,
                            ),
                          ),
                        ),
                    ],
                  ),
                  SizedBox(height: 16),
                  
                  // Pills per day
                  TextFormField(
                    controller: _pillsPerDayController,
                    decoration: InputDecoration(
                      labelText: 'Pills Per Day *',
                      hintText: 'e.g., 1',
                    ),
                    keyboardType: TextInputType.number,
                    validator: (value) {
                      if (value == null || value.isEmpty) {
                        return 'Please enter pills per day';
                      }
                      final num = int.tryParse(value);
                      if (num == null || num < 1) {
                        return 'Must be at least 1';
                      }
                      return null;
                    },
                  ),
                  SizedBox(height: 16),
                  
                  // Quantity and Unit
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _quantityController,
                          decoration: InputDecoration(
                            labelText: 'Quantity Requested *',
                            hintText: 'e.g., 30',
                          ),
                          keyboardType: TextInputType.number,
                          validator: (value) {
                            if (value == null || value.isEmpty) {
                              return 'Please enter quantity';
                            }
                            final num = int.tryParse(value);
                            if (num == null || num < 1) {
                              return 'Must be at least 1';
                            }
                            return null;
                          },
                        ),
                      ),
                      SizedBox(width: 12),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _selectedUnit,
                          decoration: InputDecoration(labelText: 'Unit *'),
                          items: ['tablets', 'capsules', 'ml', 'vials', 'units']
                              .map((unit) => DropdownMenuItem(
                                    value: unit,
                                    child: Text(unit),
                                  ))
                              .toList(),
                          onChanged: (value) {
                            setState(() {
                              _selectedUnit = value ?? 'tablets';
                            });
                          },
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 16),
                  
                  // Display box for selected date and time
                  Container(
                    margin: EdgeInsets.only(bottom: 16),
                    padding: EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: (_preferredPickupDate != null || _preferredPickupTime != null)
                          ? Color(0xFFA31D1D).withOpacity(0.1)
                          : Colors.grey[100],
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: (_preferredPickupDate != null || _preferredPickupTime != null)
                            ? Color(0xFFA31D1D).withOpacity(0.3)
                            : Colors.grey[300]!,
                        width: 1.5,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Icon(
                              Icons.event_available,
                              color: (_preferredPickupDate != null || _preferredPickupTime != null)
                                  ? Color(0xFFA31D1D)
                                  : Colors.grey[600],
                              size: 20,
                            ),
                            SizedBox(width: 8),
                            Text(
                              'Selected Pickup Schedule',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                color: (_preferredPickupDate != null || _preferredPickupTime != null)
                                    ? Color(0xFFA31D1D)
                                    : Colors.grey[600],
                              ),
                            ),
                          ],
                        ),
                        SizedBox(height: 12),
                        // Date display
                        Row(
                          children: [
                            Icon(
                              Icons.calendar_today,
                              size: 18,
                              color: _preferredPickupDate != null ? Colors.grey[700] : Colors.grey[400],
                            ),
                            SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _preferredPickupDate != null
                                    ? DateFormat('EEEE, MMMM dd, yyyy').format(_preferredPickupDate!)
                                    : 'No date selected',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w600,
                                  color: _preferredPickupDate != null ? Colors.black87 : Colors.grey[500],
                                ),
                              ),
                            ),
                          ],
                        ),
                        SizedBox(height: 8),
                        // Time display
                        Row(
                          children: [
                            Icon(
                              Icons.access_time,
                              size: 18,
                              color: _preferredPickupTime != null ? Colors.grey[700] : Colors.grey[400],
                            ),
                            SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _preferredPickupTime != null
                                    ? _preferredPickupTime!.format(context)
                                    : 'No time selected',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w600,
                                  color: _preferredPickupTime != null ? Colors.black87 : Colors.grey[500],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  
                  // Preferred pickup date - Match appointments screen style
                  ListTile(
                    contentPadding: EdgeInsets.symmetric(horizontal: 0, vertical: 4),
                    title: Text(
                      'Preferred Pickup Date *',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                        color: Colors.grey[700],
                      ),
                    ),
                    subtitle: Text(
                      _preferredPickupDate != null
                          ? DateFormat('MMMM dd, yyyy').format(_preferredPickupDate!)
                          : 'Select date',
                      style: TextStyle(
                        fontSize: 16,
                        color: _preferredPickupDate != null ? Colors.black87 : Colors.grey[600],
                        fontWeight: _preferredPickupDate != null ? FontWeight.w600 : FontWeight.normal,
                      ),
                    ),
                    trailing: Icon(
                      Icons.calendar_today,
                      color: _preferredPickupDate != null ? Color(0xFFA31D1D) : Colors.grey[600],
                    ),
                    onTap: () async {
                      if (!mounted) return;
                      final date = await showDatePicker(
                        context: context,
                        initialDate: _preferredPickupDate ?? DateTime.now().add(const Duration(days: 1)),
                        firstDate: DateTime.now().add(const Duration(days: 1)),
                        lastDate: DateTime.now().add(const Duration(days: 365)),
                      );
                      if (date != null && mounted) {
                        setState(() {
                          _preferredPickupDate = date;
                        });
                        setModalState(() {}); // Trigger modal rebuild
                      }
                    },
                  ),
                  SizedBox(height: 8),
                  
                  // Preferred pickup time - Match appointments screen style
                  ListTile(
                    contentPadding: EdgeInsets.symmetric(horizontal: 0, vertical: 4),
                    title: Text(
                      'Preferred Pickup Time (Hourly only)',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                        color: Colors.grey[700],
                      ),
                    ),
                    subtitle: Text(
                      _preferredPickupTime != null
                          ? _preferredPickupTime!.format(context)
                          : 'Select time (optional)',
                      style: TextStyle(
                        fontSize: 16,
                        color: _preferredPickupTime != null ? Colors.black87 : Colors.grey[600],
                        fontWeight: _preferredPickupTime != null ? FontWeight.w600 : FontWeight.normal,
                      ),
                    ),
                    trailing: Icon(
                      Icons.access_time,
                      color: _preferredPickupTime != null ? Color(0xFFA31D1D) : Colors.grey[600],
                    ),
                    onTap: () async {
                      if (!mounted) return;
                      final time = await showTimePicker(
                        context: context,
                        initialTime: _preferredPickupTime ?? TimeOfDay.now(),
                        builder: (context, child) {
                          return MediaQuery(
                            data: MediaQuery.of(context).copyWith(alwaysUse24HourFormat: false),
                            child: child!,
                          );
                        },
                      );
                      if (time != null) {
                        // Validate hourly
                        if (time.minute != 0) {
                          if (mounted) {
                            _showToast('Time must be on the hour (e.g., 09:00, 10:00)', isError: true);
                          }
                          return;
                        }
                        if (mounted) {
                          setState(() {
                            _preferredPickupTime = time;
                          });
                          setModalState(() {}); // Trigger modal rebuild
                        }
                      }
                    },
                  ),
                  SizedBox(height: 16),
                  
                  // Facility
                  DropdownButtonFormField<String>(
                    value: _selectedFacilityId,
                    decoration: InputDecoration(labelText: 'Pickup Facility *'),
                    items: _facilities
                        .map((facility) => DropdownMenuItem(
                              value: facility['facility_id']?.toString(),
                              child: Text(facility['facility_name'] ?? ''),
                            ))
                        .toList(),
                    onChanged: (value) {
                      setState(() {
                        _selectedFacilityId = value;
                      });
                    },
                    validator: (value) {
                      if (value == null || value.isEmpty) {
                        return 'Please select a facility';
                      }
                      return null;
                    },
                  ),
                  SizedBox(height: 16),
                  
                  // Patient notes
                  TextFormField(
                    controller: _patientNotesController,
                    decoration: InputDecoration(
                      labelText: 'Patient Notes (Optional)',
                      hintText: 'Any additional notes...',
                    ),
                    maxLines: 3,
                  ),
                  SizedBox(height: 16),
                  
                  // Kulang explanation (if needed)
                  Builder(
                    builder: (context) {
                      if (!mounted || _controllersDisposed) {
                        return SizedBox.shrink();
                      }
                      final remaining = int.tryParse(_remainingPillsController.text) ?? 0;
                      final pillsPerDay = int.tryParse(_pillsPerDayController.text) ?? 1;
                      const daysSinceLastPickup = 30;
                      final expectedPills = daysSinceLastPickup * pillsPerDay;
                      final isKulang = remaining < expectedPills - 5;
                      
                      if (isKulang && _remainingPillsController.text.isNotEmpty) {
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            TextFormField(
                              controller: _kulangExplanationController,
                              decoration: InputDecoration(
                                labelText: 'Explanation for Low Pill Count *',
                                hintText: 'Please explain why you have fewer pills...',
                              ),
                              maxLines: 3,
                              validator: (value) {
                                if (value == null || value.isEmpty) {
                                  return 'Please provide an explanation';
                                }
                                return null;
                              },
                            ),
                            SizedBox(height: 16),
                          ],
                        );
                      }
                      return SizedBox.shrink();
                    },
                  ),
                  
                  SizedBox(height: 30),
                  
                  // Submit button
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      onPressed: _isMarking ? null : _submitRefillRequest,
                      style: ElevatedButton.styleFrom(
                        padding: EdgeInsets.symmetric(vertical: 16),
                        backgroundColor: Color(0xFFA31D1D),
                        foregroundColor: Colors.white,
                      ),
                      child: _isMarking
                          ? SizedBox(
                              height: 20,
                              width: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                              ),
                            )
                          : Text(
                              'Submit Request',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
        );
      },
    );
  }

  void _showDispenseEventsModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => _buildDispenseEventsModal(),
    );
  }

  Widget _buildDispenseEventsModal() {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.9,
      ),
      child: Column(
        children: [
          // Handle bar
          Container(
            margin: EdgeInsets.only(top: 12),
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: Colors.grey[300],
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          
          // Header
          Padding(
            padding: EdgeInsets.all(20),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Select Dispense Event for Refill Request',
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF1A1A1A),
                  ),
                ),
                IconButton(
                  icon: Icon(Icons.close),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
          ),
          Divider(height: 1),
          
          // Events list
          Expanded(
            child: _dispenseEvents.isEmpty
                ? Center(
                    child: Padding(
                      padding: EdgeInsets.all(40),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.medication, size: 48, color: Colors.grey[400]),
                          SizedBox(height: 16),
                          Text(
                            'No dispense events found',
                            style: TextStyle(color: Colors.grey[600]),
                          ),
                          SizedBox(height: 8),
                          Text(
                            'Medications must be dispensed first',
                            style: TextStyle(color: Colors.grey[500], fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                  )
                : ListView.builder(
                    padding: EdgeInsets.all(20),
                    itemCount: _dispenseEvents.length,
                    itemBuilder: (context, index) {
                      final event = _dispenseEvents[index];
                      return Card(
                        margin: EdgeInsets.only(bottom: 12),
                        child: ListTile(
                          title: Text(
                            event['medication_name'] ?? 'Unknown',
                            style: TextStyle(fontWeight: FontWeight.w600),
                          ),
                          subtitle: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              if (event['dosage'] != null)
                                Text('Dosage: ${event['dosage']}'),
                              if (event['frequency'] != null)
                                Text('Frequency: ${event['frequency']}'),
                              if (event['dispensed_date'] != null)
                                Text(
                                  'Dispensed: ${DateTime.parse(event['dispensed_date']).toString().split(' ')[0]}',
                                ),
                            ],
                          ),
                          trailing: ElevatedButton(
                            onPressed: () {
                              Navigator.pop(context);
                              _selectDispenseEventForRefill(event);
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Color(0xFFA31D1D),
                              foregroundColor: Colors.white,
                            ),
                            child: Text('Request Refill'),
                          ),
                          onTap: () {
                            Navigator.pop(context);
                            _selectDispenseEventForRefill(event);
                          },
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildAdherenceCard() {
    final activeReminders = _reminders.where((r) => r['active'] != false).length;
    final overallAdherence = _adherenceRate;
    
    final adherenceClass = overallAdherence >= 95 
        ? 'success' 
        : overallAdherence >= 80 
            ? 'warning' 
            : 'danger';

    return Container(
      margin: EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: Colors.grey[200]!,
          width: 1,
        ),
      ),
      child: Padding(
        padding: EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Adherence Overview',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w600,
                color: Color(0xFF1A1A1A),
                letterSpacing: -0.3,
              ),
            ),
            SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: _buildStatCard(
                    'Active Reminders',
                    '$activeReminders',
                    Icons.notifications_outlined,
                    Color(0xFF2563EB),
                  ),
                ),
                SizedBox(width: 12),
                Expanded(
                  child: _buildStatCard(
                    'Adherence Rate',
                    '${overallAdherence.toStringAsFixed(1)}%',
                    Icons.trending_up,
                    adherenceClass == 'success' 
                        ? Color(0xFF10B981) 
                        : adherenceClass == 'warning' 
                            ? Colors.orange 
                            : Color(0xFFEF4444),
                  ),
                ),
              ],
            ),
            SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _buildStatCard(
                    'Taken',
                    '${_adherenceSummary['taken_records'] ?? 0}',
                    Icons.check_circle_outline,
                    Color(0xFF10B981),
                  ),
                ),
                SizedBox(width: 12),
                Expanded(
                  child: _buildStatCard(
                    'Missed',
                    '${_adherenceSummary['missed_records'] ?? 0}',
                    Icons.warning_amber_rounded,
                    Colors.orange,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatCard(String label, String value, IconData icon, Color color) {
    return Container(
      padding: EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: color),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 12,
                    color: Colors.grey[600],
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
          SizedBox(height: 8),
          Text(
            value,
            style: TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.bold,
              color: color,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: EdgeInsets.all(40),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 120,
              height: 120,
              decoration: BoxDecoration(
                color: Color(0xFFF5F5F5),
                shape: BoxShape.circle,
              ),
              child: Icon(
                Icons.medication_outlined,
                size: 56,
                color: Colors.grey[400],
              ),
            ),
            SizedBox(height: 32),
            Text(
              'No Medication Reminders',
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w600,
                color: Color(0xFF1A1A1A),
                letterSpacing: -0.5,
              ),
            ),
            SizedBox(height: 8),
            Text(
              'Create your first reminder to get started',
              style: TextStyle(
                fontSize: 15,
                color: Colors.grey[600],
                height: 1.4,
              ),
              textAlign: TextAlign.center,
            ),
            SizedBox(height: 32),
            ElevatedButton(
              onPressed: () => _showAddReminderModal(),
              style: ElevatedButton.styleFrom(
                padding: EdgeInsets.symmetric(horizontal: 32, vertical: 16),
                backgroundColor: Color(0xFFA31D1D),
                foregroundColor: Colors.white,
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8),
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.add, size: 20),
                  SizedBox(width: 8),
                  Text(
                    'Add Reminder',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMedicationCard(Map<String, dynamic> reminder) {
    final reminderTime = reminder['reminder_time'] ?? '09:00:00';
    final timeStr = _formatTimeFromString(reminderTime.toString()); // Format as 12-hour
    final medicationName = reminder['medication_name'] ?? 'Medication';
    final dosage = reminder['dosage'] ?? '';
    final frequency = reminder['frequency'] ?? 'daily';
    final prescriptionId = reminder['prescription_id']?.toString();
    final reminderId = reminder['reminder_id']?.toString() ?? 
                       reminder['medication_reminder_id']?.toString() ?? 
                       prescriptionId ?? '';
    
    // Check if today's dose was already recorded
    final today = DateTime.now();
    final todayStr = '${today.year}-${today.month.toString().padLeft(2, '0')}-${today.day.toString().padLeft(2, '0')}';
    final todayRecord = prescriptionId != null && prescriptionId.isNotEmpty
        ? _adherenceRecords.firstWhere(
            (record) {
              final recPrescriptionId =
                  record['prescription_id']?.toString() ?? '';
              final rawDate = record['adherence_date']?.toString() ?? '';
              final recDateOnly = rawDate.split(' ').first;
              return recPrescriptionId == prescriptionId &&
                  recDateOnly == todayStr;
            },
            orElse: () => {},
          )
        : <String, dynamic>{};
    
    // Get adherence for this reminder
    final reminderAdherence = _getReminderAdherence(reminder);

    return Container(
      key: reminderId.isNotEmpty ? ValueKey(reminderId) : null,
      margin: EdgeInsets.only(bottom: 12),
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        elevation: 0,
        child: InkWell(
          onTap: () => _showMedicationDetails(reminder),
          borderRadius: BorderRadius.circular(12),
          child: Container(
            padding: EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: Colors.grey[200]!,
                width: 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Time indicator
                    Container(
                      width: 56,
                      child: Column(
                        children: [
                          Text(
                            timeStr,
                            style: TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF1A1A1A),
                              height: 1,
                            ),
                          ),
                          SizedBox(height: 4),
                          Text(
                            'Time',
                            style: TextStyle(
                              fontSize: 11,
                              color: Colors.grey[600],
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ),
                    SizedBox(width: 20),
                    // Content
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            medicationName,
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFF1A1A1A),
                              letterSpacing: -0.3,
                            ),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          SizedBox(height: 16),
                          _buildInfoRow(
                            Icons.schedule,
                            'Take $frequency at ${_formatTimeFromString(reminder['reminder_time'] ?? '09:00:00')}',
                          ),
                          if (dosage.isNotEmpty) ...[
                            SizedBox(height: 10),
                            _buildInfoRow(
                              Icons.science_outlined,
                              'Dosage: $dosage',
                            ),
                          ],
                          if (reminderAdherence != null && prescriptionId != null && prescriptionId.isNotEmpty) ...[
                            SizedBox(height: 10),
                            _buildInfoRow(
                              Icons.trending_up,
                              'Adherence: ${reminderAdherence['percentage']}% (${reminderAdherence['takenCount']}/${reminderAdherence['totalCount']} doses)',
                            ),
                          ],
                          if (todayRecord.isNotEmpty && prescriptionId != null && prescriptionId.isNotEmpty) ...[
                            SizedBox(height: 10),
                            Container(
                              padding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                              decoration: BoxDecoration(
                                color: (todayRecord['taken'] == true ? Color(0xFF10B981) : Colors.orange).withOpacity(0.1),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    todayRecord['taken'] == true ? Icons.check_circle : Icons.close,
                                    size: 14,
                                    color: todayRecord['taken'] == true ? Color(0xFF10B981) : Colors.orange,
                                  ),
                                  SizedBox(width: 6),
                                  Text(
                                    'Today: ${todayRecord['taken'] == true ? 'Taken' : 'Missed'}',
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: todayRecord['taken'] == true ? Color(0xFF10B981) : Colors.orange,
                                      fontWeight: FontWeight.w600,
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
                SizedBox(height: 16),
                // Check prescription status and next reminder time
                Builder(
                  builder: (context) {
                    // Check if prescription has ended
                    final prescriptionEnded = prescriptionId != null && prescriptionId.isNotEmpty
                        ? !_isPrescriptionActive(prescriptionId)
                        : false;
                    
                    // Check if there are any adherence records at all for this prescription
                    final hasAnyAdherenceRecordsForPrescription = prescriptionId != null && prescriptionId.isNotEmpty
                        ? _adherenceRecords.any(
                            (record) => record['prescription_id']?.toString() == prescriptionId,
                          )
                        : false;
                    
                    // Get prescription item for this medication
                    Map<String, dynamic>? prescriptionItem;
                    if (prescriptionId != null && prescriptionId.isNotEmpty && medicationName != null) {
                      prescriptionItem = _getPrescriptionItem(prescriptionId, medicationName);
                    }
                    
                    // Calculate next reminder time
                    final nextReminderTime = _getNextReminderTime(reminder, prescriptionItem);
                    final now = DateTime.now();
                    final isBeforeNextReminder = nextReminderTime != null && now.isBefore(nextReminderTime);
                    
                    // Determine if today's dose has already been recorded (taken OR missed)
                    bool todayHasRecord = todayRecord.isNotEmpty;
                    bool todayIsTaken = false;

                    if (todayRecord.isNotEmpty) {
                      todayIsTaken =
                          todayRecord['taken'] == true || todayRecord['taken'] == 1;
                    } else if (prescriptionId != null &&
                        _handledTodayStatus.containsKey(prescriptionId)) {
                      todayHasRecord = true;
                      todayIsTaken = _handledTodayStatus[prescriptionId] == true;
                    }

                    final isButtonDisabled = _isMarking ||
                        todayHasRecord ||
                        prescriptionEnded ||
                        (todayRecord.isNotEmpty &&
                            hasAnyAdherenceRecordsForPrescription &&
                            isBeforeNextReminder);
                    
                    // Get button label and message
                    String buttonLabel = 'Taken';
                    String? disabledMessage;
                    if (prescriptionEnded) {
                      buttonLabel = 'Prescription Ended';
                      disabledMessage = 'This prescription has ended.';
                    } else if (todayRecord.isNotEmpty && hasAnyAdherenceRecordsForPrescription && isBeforeNextReminder && nextReminderTime != null) {
                      final timeUntilNext = nextReminderTime.difference(now);
                      final hours = timeUntilNext.inHours;
                      final minutes = timeUntilNext.inMinutes % 60;
                      if (hours > 0) {
                        buttonLabel = 'Next: ${hours}h ${minutes}m';
                      } else {
                        buttonLabel = 'Next: ${minutes}m';
                      }
                      disabledMessage = 'Next reminder at ${_formatTimeFromString('${nextReminderTime.hour.toString().padLeft(2, '0')}:${nextReminderTime.minute.toString().padLeft(2, '0')}:00')}';
                    } else if (todayHasRecord) {
                      buttonLabel = todayIsTaken ? 'Already Taken' : 'Already Missed';
                    }

                    // Build optional \"next reminder\" message based on database records
                    String? nextReminderMessage;
                    if (todayIsTaken && nextReminderTime != null) {
                      final todayDate = DateTime(now.year, now.month, now.day);
                      final nextDate = DateTime(
                        nextReminderTime.year,
                        nextReminderTime.month,
                        nextReminderTime.day,
                      );
                      final isTomorrow =
                          nextDate.difference(todayDate).inDays == 1;

                      final timeString = _formatTimeFromString(
                        '${nextReminderTime.hour.toString().padLeft(2, '0')}:${nextReminderTime.minute.toString().padLeft(2, '0')}:00',
                      );

                      nextReminderMessage = isTomorrow
                          ? 'Next reminder tomorrow at $timeString'
                          : 'Next reminder at $timeString';
                    }

                    return prescriptionId != null && prescriptionId.isNotEmpty
                          ? GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () {}, // Absorb tap to prevent parent InkWell from receiving it
                              child: Column(
                                children: [
                                  if (disabledMessage != null && isButtonDisabled) ...[
                                    Container(
                                      padding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                      margin: EdgeInsets.only(bottom: 8),
                                      decoration: BoxDecoration(
                                        color: Colors.blue.withOpacity(0.1),
                                        borderRadius: BorderRadius.circular(6),
                                        border: Border.all(color: Colors.blue.withOpacity(0.3)),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(Icons.schedule, size: 14, color: Colors.blue),
                                          SizedBox(width: 6),
                                          Text(
                                            disabledMessage,
                                            style: TextStyle(
                                              fontSize: 11,
                                              color: Colors.blue[800],
                                              fontWeight: FontWeight.w500,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                  Row(
                                    children: [
                                      Expanded(
                                        child: ElevatedButton.icon(
                                          onPressed: isButtonDisabled
                                              ? null
                                              : () async {
                                                  if (_isMarking) return;
                                                  try {
                                                    await _markAsTaken(reminder, true);
                                                  } catch (e) {
                                                    if (mounted) {
                                                      ScaffoldMessenger.of(context).showSnackBar(
                                                        SnackBar(
                                                          content: Text('Error marking medication: ${e.toString()}'),
                                                          backgroundColor: Colors.red,
                                                          duration: const Duration(seconds: 3),
                                                        ),
                                                      );
                                                    }
                                                  }
                                                },
                                          icon: Icon(
                                            Icons.check_circle, 
                                            size: 16,
                                            color: isButtonDisabled
                                                ? Colors.grey
                                                : Colors.white,
                                          ),
                                          label: Text(
                                            buttonLabel,
                                            style: TextStyle(fontSize: 12),
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                          style: ElevatedButton.styleFrom(
                                            backgroundColor: isButtonDisabled
                                                ? Colors.grey[300]
                                                : const Color(0xFF10B981),
                                            foregroundColor: isButtonDisabled
                                                ? Colors.grey[600]
                                                : Colors.white,
                                            padding: EdgeInsets.symmetric(vertical: 12, horizontal: 8),
                                            shape: RoundedRectangleBorder(
                                              borderRadius: BorderRadius.circular(8),
                                            ),
                                            elevation: 0,
                                          ),
                                        ),
                                      ),
                                      SizedBox(width: 8),
                                      Expanded(
                                        child: OutlinedButton.icon(
                                          onPressed: isButtonDisabled
                                              ? null
                                              : () async {
                                                  if (_isMarking) return;
                                                  try {
                                                    await _markAsTaken(reminder, false);
                                                  } catch (e) {
                                                    if (mounted) {
                                                      ScaffoldMessenger.of(context).showSnackBar(
                                                        SnackBar(
                                                          content: Text('Error marking medication: ${e.toString()}'),
                                                          backgroundColor: Colors.red,
                                                          duration: const Duration(seconds: 3),
                                                        ),
                                                      );
                                                    }
                                                  }
                                                },
                                          icon: Icon(
                                            Icons.close, 
                                            size: 16,
                                            color: isButtonDisabled
                                                ? Colors.grey
                                                : Colors.orange,
                                          ),
                                          label: Text(
                                            'Missed',
                                            style: TextStyle(fontSize: 12),
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                          style: OutlinedButton.styleFrom(
                                            foregroundColor: isButtonDisabled
                                                ? Colors.grey
                                                : Colors.orange,
                                            side: BorderSide(
                                              color: isButtonDisabled
                                                  ? Colors.grey
                                                  : Colors.orange, 
                                              width: 1.5,
                                            ),
                                            padding: EdgeInsets.symmetric(vertical: 12, horizontal: 8),
                                            shape: RoundedRectangleBorder(
                                              borderRadius: BorderRadius.circular(8),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  if (nextReminderMessage != null) ...[
                                    SizedBox(height: 8),
                                    Container(
                                      padding: EdgeInsets.symmetric(
                                          horizontal: 12, vertical: 8),
                                      decoration: BoxDecoration(
                                        color: Colors.blue.withOpacity(0.05),
                                        borderRadius: BorderRadius.circular(6),
                                        border: Border.all(
                                          color:
                                              Colors.blue.withOpacity(0.3),
                                        ),
                                      ),
                                      child: Row(
                                        children: [
                                          Icon(
                                            Icons.schedule,
                                            size: 14,
                                            color: Colors.blue,
                                          ),
                                          SizedBox(width: 6),
                                          Expanded(
                                            child: Text(
                                              nextReminderMessage,
                                              style: TextStyle(
                                                fontSize: 11,
                                                color: Colors.blue[800],
                                                fontWeight: FontWeight.w500,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            )
                          : Container(
                              padding: EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.orange.withOpacity(0.1),
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(color: Colors.orange.withOpacity(0.3)),
                              ),
                              child: Row(
                                children: [
                                  Icon(Icons.info_outline, size: 18, color: Colors.orange),
                                  SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      'Link to prescription to track adherence',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.orange[800],
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            );
                  },
                ),
                if (todayRecord.isEmpty) SizedBox(height: 12),
                // Edit and Delete buttons
                Row(
                  children: [
                    Flexible(
                      child: OutlinedButton.icon(
                        onPressed: () => _showEditReminderModal(reminder),
                        icon: Icon(Icons.edit, size: 14),
                        label: Text('Edit', style: TextStyle(fontSize: 11)),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Color(0xFF17a2b8),
                          side: BorderSide(color: Color(0xFF17a2b8)),
                          padding: EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                          minimumSize: Size(0, 36),
                        ),
                      ),
                    ),
                    SizedBox(width: 6),
                    Flexible(
                      child: OutlinedButton.icon(
                        onPressed: () => _handleDeleteReminder(reminderId),
                        icon: Icon(Icons.delete, size: 14),
                        label: Text('Delete', style: TextStyle(fontSize: 11)),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.red,
                          side: BorderSide(color: Colors.red),
                          padding: EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                          minimumSize: Size(0, 36),
                        ),
                      ),
                    ),
                    SizedBox(width: 6),
                    Flexible(
                      child: OutlinedButton.icon(
                        onPressed: () => _toggleReminderActive(reminder),
                        icon: Icon(
                          (reminder['active'] == true || reminder['active'] == 1)
                              ? Icons.pause
                              : Icons.play_arrow,
                          size: 14,
                        ),
                        label: Text(
                          (reminder['active'] == true || reminder['active'] == 1)
                              ? 'Pause'
                              : 'Resume',
                          style: TextStyle(fontSize: 11),
                        ),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.grey[700],
                          side: BorderSide(color: Colors.grey[700]!),
                          padding: EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                          minimumSize: Size(0, 36),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildInfoRow(IconData icon, String text) {
    return Row(
      children: [
        Icon(
          icon,
          size: 16,
          color: Colors.grey[600],
        ),
        SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 14,
              color: Colors.grey[700],
              height: 1.4,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  Map<String, dynamic>? _getReminderAdherence(Map<String, dynamic> reminder) {
    final prescriptionId = reminder['prescription_id']?.toString();
    if (prescriptionId == null || prescriptionId.isEmpty) return null;
    
    final prescriptionAdherence = _adherenceRecords.where(
      (record) => record['prescription_id']?.toString() == prescriptionId
    ).toList();
    
    if (prescriptionAdherence.isEmpty) return null;
    
    final takenCount = prescriptionAdherence.where((r) => r['taken'] == true || r['taken'] == 1).length;
    final totalCount = prescriptionAdherence.length;
    final percentage = totalCount > 0 ? ((takenCount / totalCount) * 100).round() : 0;
    
    return {
      'percentage': percentage,
      'takenCount': takenCount,
      'totalCount': totalCount,
    };
  }

  // Refill requests functions
  Future<void> _loadMyMedications() async {
    if (_patientId == null) return;
    
    try {
      setState(() => _isLoading = true);
      final result = await ApiService.getPatientMedications(_patientId!);
      
      if (result['success'] == true) {
        List<dynamic> medications = result['data'] ?? [];
        
        // Also load reminders to merge with medications
        final remindersResult = await ApiService.getMedicationReminders(patientId: _patientId);
        if (remindersResult['success'] == true) {
          final remindersList = remindersResult['data'] ?? [];
          final remindersMap = <String, dynamic>{};
          
          for (var reminder in remindersList) {
            final medName = reminder['medication_name']?.toString().toLowerCase();
            if (medName != null) {
              remindersMap[medName] = reminder;
            }
          }
          
          // Merge reminder data into medications
          medications = medications.map((med) {
            final reminder = remindersMap[med['medication_name']?.toString().toLowerCase()];
            if (reminder != null) {
              return {
                ...med,
                'reminder': {
                  'reminder_id': reminder['reminder_id'] ?? reminder['id'],
                  'dosage': reminder['dosage'] ?? med['dosage'],
                  'frequency': reminder['frequency'] ?? med['frequency'],
                  'reminder_time': reminder['reminder_time'],
                  'active': reminder['active'],
                  'browser_notifications': reminder['browser_notifications'],
                  'sound_preference': reminder['sound_preference'],
                  'special_instructions': reminder['special_instructions'],
                }
              };
            }
            return med;
          }).toList();
        }
        
        if (mounted) {
          setState(() {
            _myMedications = medications;
            _isLoading = false;
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _myMedications = [];
            _isLoading = false;
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _myMedications = [];
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _loadRefillRequests() async {
    if (_patientId == null) return;
    
    try {
      final result = await ApiService.getRefillRequests(patientId: _patientId);
      if (result['success'] == true) {
        if (mounted) {
          setState(() {
            _refillRequests = result['data'] ?? [];
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _refillRequests = [];
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _refillRequests = [];
        });
      }
    }
  }

  Future<void> _loadFacilities() async {
    try {
      final result = await ApiService.getFacilities();
      if (result['success'] == true) {
        if (mounted) {
          setState(() {
            _facilities = result['data'] ?? [];
          });
        }
      }
    } catch (e) {
      // Error loading facilities
    }
  }

  Future<void> _loadDispenseEvents() async {
    if (_patientId == null) return;
    
    try {
      final result = await ApiService.getDispenseEvents(_patientId!);
      if (result['success'] == true) {
        if (mounted) {
          setState(() {
            _dispenseEvents = result['data'] ?? [];
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _dispenseEvents = [];
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _dispenseEvents = [];
        });
      }
    }
  }

  /// Calculate remaining pills for a medication
  /// 
  /// **Source of Remaining Pills:**
  /// 1. **From API `/api/patients/:patientId/medications`**: 
  ///    - Calculates `estimated_remaining_pills` based on:
  ///      - Total dispensed quantity from `dispense_events` table
  ///      - Days since last dispense
  ///      - Pills per day (estimated from frequency: "twice" = 2, "three" = 3, "four" = 4, else 1)
  ///      - Adherence percentage from `medication_adherence` table
  ///    - Formula: `estimatedRemainingPills = total_dispensed - (daysSinceLastDispense * pillsPerDay * adherencePercentage / 100)`
  /// 
  /// 2. **From API `/api/refill-requests/calculate-remaining/:patientId/:medicationId`**:
  ///    - Called when user clicks "Fetch" button
  ///    - Uses same calculation logic as above
  /// 
  /// 3. **Auto-populated from medication data**:
  ///    - When opening refill modal, if medication has `estimated_remaining_pills`, it's auto-filled
  Future<void> _calculateRemainingPills(String medicationId, String? prescriptionId) async {
    if (_patientId == null) return;
    
    try {
      final result = await ApiService.calculateRemainingPills(
        patientId: _patientId!,
        medicationId: medicationId,
        prescriptionId: prescriptionId,
      );
      
      if (result['success'] == true && result['data'] != null) {
        final data = result['data'];
        if (data['estimated_remaining'] != null) {
          if (mounted && !_controllersDisposed) {
            setState(() {
              _remainingPillsController.text = data['estimated_remaining'].toString();
              if (data['pills_per_day'] != null) {
                _pillsPerDayController.text = data['pills_per_day'].toString();
              }
            });
            _showToast('Remaining pills calculated: ${data['estimated_remaining']} pills', isError: false);
          }
        } else {
          if (mounted) {
            _showToast('Could not calculate remaining pills. Please enter manually.', isError: false);
          }
        }
      } else {
        if (mounted) {
          _showToast('Could not calculate remaining pills. Please enter manually.', isError: false);
        }
      }
    } catch (e) {
      if (mounted) {
        _showToast('Error calculating remaining pills. Please enter manually.', isError: true);
      }
    }
  }

  Future<void> _submitRefillRequest() async {
    if (!mounted || _controllersDisposed) return;
    
    if (!_refillFormKey.currentState!.validate()) return;
    if (_patientId == null) {
      if (mounted) {
        _showToast('Patient ID not found. Please login again.', isError: true);
      }
      return;
    }
    
    if (_selectedMedication == null) {
      if (mounted) {
        _showToast('Please select a medication', isError: true);
      }
      return;
    }
    
    if (_remainingPillsController.text.isEmpty || _quantityController.text.isEmpty || 
        _selectedFacilityId == null || _preferredPickupDate == null) {
      if (mounted) {
        _showToast('Please fill in all required fields', isError: true);
      }
      return;
    }
    
    final remainingPills = int.tryParse(_remainingPillsController.text);
    if (remainingPills == null || remainingPills < 0) {
      if (mounted) {
        _showToast('Remaining pill count must be a valid number', isError: true);
      }
      return;
    }
    
    // Validate pickup date is future
    final tomorrow = DateTime.now().add(const Duration(days: 1));
    if (_preferredPickupDate!.isBefore(tomorrow)) {
      if (mounted) {
        _showToast('Pickup date must be at least one day in advance', isError: true);
      }
      return;
    }
    
    // Check if kulang explanation is needed
    final pillsPerDay = int.tryParse(_pillsPerDayController.text) ?? 1;
    const daysSinceLastPickup = 30;
    final expectedPills = daysSinceLastPickup * pillsPerDay;
    final isKulang = remainingPills < expectedPills - 5;
    
    if (isKulang && _kulangExplanationController.text.isEmpty) {
      if (mounted) {
        _showToast('Please provide an explanation for low pill count', isError: true);
      }
      return;
    }
    
    try {
      if (mounted) {
        setState(() => _isMarking = true);
      }
      
      final requestData = {
        'patient_id': _patientId,
        'medication_id': _selectedMedication!['medication_id'],
        'prescription_id': _selectedMedication!['prescription']?['prescription_id'],
        'facility_id': _selectedFacilityId,
        'quantity': int.parse(_quantityController.text),
        'unit': _selectedUnit,
        'preferred_pickup_date': '${_preferredPickupDate!.year}-${_preferredPickupDate!.month.toString().padLeft(2, '0')}-${_preferredPickupDate!.day.toString().padLeft(2, '0')}',
        'preferred_pickup_time': _preferredPickupTime != null 
            ? '${_preferredPickupTime!.hour.toString().padLeft(2, '0')}:${_preferredPickupTime!.minute.toString().padLeft(2, '0')}:00'
            : null,
        'patient_notes': _patientNotesController.text.isEmpty ? null : _patientNotesController.text,
        'remaining_pill_count': remainingPills,
        'pills_per_day': pillsPerDay,
        'kulang_explanation': isKulang && _kulangExplanationController.text.isNotEmpty 
            ? _kulangExplanationController.text 
            : null,
      };
      
      final result = await ApiService.submitRefillRequest(requestData);
      
      if (result['success'] == true) {
        if (mounted) {
          _showToast('Refill request submitted successfully', isError: false);
          if (Navigator.canPop(context)) {
            Navigator.pop(context); // Close modal
          }
          if (mounted) {
            setState(() {
              _selectedMedication = null;
              _selectedDispenseEvent = null;
              _isMarking = false;
            });
            await _loadRefillRequests();
          }
        }
      } else {
        if (mounted) {
          _showToast(result['message'] ?? 'Failed to submit refill request', isError: true);
          setState(() => _isMarking = false);
        }
      }
    } catch (e) {
      if (mounted) {
        _showToast('Error: ${e.toString()}', isError: true);
        setState(() => _isMarking = false);
      }
    }
  }

  void _openRefillModal(Map<String, dynamic> medication) {
    if (!mounted || _controllersDisposed) return;
    
    setState(() {
      _selectedMedication = medication;
      _quantityController.clear();
      _remainingPillsController.clear();
      _pillsPerDayController.text = '1';
      _patientNotesController.clear();
      _kulangExplanationController.clear();
      _selectedUnit = medication['form'] == 'tablet' ? 'tablets' : 
                      medication['form'] == 'capsule' ? 'capsules' :
                      medication['form'] == 'syrup' ? 'ml' :
                      medication['form'] == 'injection' ? 'vials' : 'units';
      _selectedFacilityId = null;
      _preferredPickupDate = null;
      _preferredPickupTime = null;
      
      // Try to auto-calculate remaining pills
      if (medication['prescription']?['prescription_id'] != null && 
          medication['medication_id'] != null) {
        _calculateRemainingPills(
          medication['medication_id'],
          medication['prescription']?['prescription_id'],
        );
      } else if (medication['estimated_remaining_pills'] != null) {
        _remainingPillsController.text = medication['estimated_remaining_pills'].toString();
      }
      
      // Estimate pills per day from frequency
      final frequency = medication['frequency']?.toString().toLowerCase() ?? '';
      if (frequency.contains('twice')) {
        _pillsPerDayController.text = '2';
      } else if (frequency.contains('three')) {
        _pillsPerDayController.text = '3';
      } else if (frequency.contains('four')) {
        _pillsPerDayController.text = '4';
      }
    });
    
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => _buildRefillRequestModal(),
    );
  }

  void _closeRefillModal() {
    if (mounted && Navigator.canPop(context)) {
      Navigator.pop(context);
    }
    if (mounted) {
      setState(() {
        _selectedMedication = null;
        _selectedDispenseEvent = null;
      });
    }
  }

  void _openDispenseEventsModal() async {
    await _loadDispenseEvents();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => _buildDispenseEventsModal(),
    );
  }

  void _selectDispenseEventForRefill(Map<String, dynamic> event) {
    if (!mounted || _controllersDisposed) return;
    if (Navigator.canPop(context)) {
      Navigator.pop(context); // Close dispense events modal
    }
    
    setState(() {
      _selectedDispenseEvent = event;
      
      // Prepare medication data from dispense event
      _selectedMedication = {
        'medication_id': event['medication_id'],
        'medication_name': event['medication_name'],
        'generic_name': event['generic_name'],
        'form': event['form'],
        'strength': event['strength'],
        'dosage': event['dosage'],
        'frequency': event['frequency'],
        'prescription': {
          'prescription_id': event['prescription_id'],
          'prescription_number': event['prescription_number'],
        },
      };
      
      // Estimate pills per day
      final frequency = event['frequency']?.toString().toLowerCase() ?? '';
      if (frequency.contains('twice')) {
        _pillsPerDayController.text = '2';
      } else if (frequency.contains('three')) {
        _pillsPerDayController.text = '3';
      } else if (frequency.contains('four')) {
        _pillsPerDayController.text = '4';
      } else {
        _pillsPerDayController.text = '1';
      }
      
      _selectedUnit = event['form'] == 'tablet' ? 'tablets' : 
                     event['form'] == 'capsule' ? 'capsules' :
                     event['form'] == 'syrup' ? 'ml' :
                     event['form'] == 'injection' ? 'vials' : 'units';
      
      _quantityController.clear();
      _remainingPillsController.clear();
      _patientNotesController.clear();
      _kulangExplanationController.clear();
      _selectedFacilityId = null;
      _preferredPickupDate = null;
      _preferredPickupTime = null;
    });
    
    // Calculate remaining pills
    if (event['prescription_id'] != null && event['medication_id'] != null) {
      _calculateRemainingPills(event['medication_id'], event['prescription_id']);
    }
    
    // Show refill modal
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => _buildRefillRequestModal(),
    );
  }

  Future<void> _handleUpdateReminder() async {
    if (!mounted || _controllersDisposed || _editingReminder == null) return;
    if (!_formKey.currentState!.validate()) return;
    
    final medicationName = _medicationName.trim().isNotEmpty 
        ? _medicationName.trim() 
        : _medicationNameController.text.trim();
    
    if (medicationName.isEmpty) {
      if (mounted) {
        _showToast('Please enter a medication name', isError: true);
      }
      return;
    }
    
    try {
      if (mounted) {
        setState(() => _isMarking = true);
      }
      
      final reminderId = _editingReminder!['reminder_id']?.toString() ?? 
                        _editingReminder!['id']?.toString();
      
      if (reminderId == null) {
        if (mounted) {
          _showToast('Reminder ID not found', isError: true);
          setState(() => _isMarking = false);
        }
        return;
      }
      
      final timeStr = _formatTime24Hour(_selectedTime);
      
      final reminderData = {
        'medication_name': medicationName,
        'dosage': _dosageController.text.trim().isEmpty ? null : _dosageController.text.trim(),
        'frequency': _selectedFrequency,
        'reminder_time': timeStr,
        'active': _isActive,
        'browser_notifications': _browserNotifications,
        'sound_preference': _selectedSoundPreference,
        'special_instructions': _specialInstructionsController.text.trim().isEmpty 
            ? null 
            : _specialInstructionsController.text.trim(),
        'prescription_id': _selectedPrescriptionId,
      };
      
      final result = await ApiService.updateMedicationReminder(reminderId, reminderData);
      
      if (result['success'] == true) {
        if (mounted) {
          _showToast('Reminder updated successfully', isError: false);
          if (Navigator.canPop(context)) {
            Navigator.pop(context); // Close modal
          }
          if (mounted) {
            setState(() {
              _editingReminder = null;
              _isMarking = false;
            });
            await _loadReminders();
          }
        }
      } else {
        if (mounted) {
          _showToast(result['message'] ?? 'Failed to update reminder', isError: true);
          setState(() => _isMarking = false);
        }
      }
    } catch (e) {
      if (mounted) {
        _showToast('Error: ${e.toString()}', isError: true);
        setState(() => _isMarking = false);
      }
    }
  }

  Future<void> _handleDeleteReminder(String reminderId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Reminder'),
        content: const Text('Are you sure you want to delete this reminder?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );
    
    if (confirm != true) return;
    
    try {
      if (mounted) {
        setState(() => _isMarking = true);
      }
      final result = await ApiService.deleteMedicationReminder(reminderId);
      
      if (result['success'] == true) {
        if (mounted) {
          _showToast('Reminder deleted successfully', isError: false);
          setState(() => _isMarking = false);
          await _loadReminders();
        }
      } else {
        if (mounted) {
          _showToast(result['message'] ?? 'Failed to delete reminder', isError: true);
          setState(() => _isMarking = false);
        }
      }
    } catch (e) {
      if (mounted) {
        _showToast('Error: ${e.toString()}', isError: true);
        setState(() => _isMarking = false);
      }
    }
  }

  Future<void> _toggleReminderActive(Map<String, dynamic> reminder) async {
    try {
      final reminderId = reminder['reminder_id']?.toString() ?? reminder['id']?.toString();
      if (reminderId == null) return;
      
      final updatedReminder = {
        ...reminder,
        'active': !(reminder['active'] == true || reminder['active'] == 1),
      };
      
      final result = await ApiService.updateMedicationReminder(reminderId, updatedReminder);
      
      if (result['success'] == true) {
        if (mounted) {
          _showToast(
            updatedReminder['active'] ? 'Reminder activated' : 'Reminder deactivated',
            isError: false,
          );
          await _loadReminders();
        }
      }
    } catch (e) {
      if (mounted) {
        _showToast('Failed to update reminder', isError: true);
      }
    }
  }

  void _showEditReminderModal(Map<String, dynamic> reminder) {
    if (!mounted || _controllersDisposed) return;
    
    setState(() {
      _editingReminder = reminder;
      _medicationName = reminder['medication_name'] ?? '';
      _medicationNameController.text = _medicationName;
      _dosageController.text = reminder['dosage'] ?? '';
      _selectedFrequency = _normalizeFrequency(reminder['frequency']?.toString());
      _specialInstructionsController.text = reminder['special_instructions'] ?? '';
      _selectedSoundPreference = reminder['sound_preference'] ?? 'default';
      _isActive = reminder['active'] == true || reminder['active'] == 1;
      _browserNotifications = reminder['browser_notifications'] == true || reminder['browser_notifications'] == 1;
      _selectedPrescriptionId = reminder['prescription_id']?.toString();
      
      // Parse reminder time
      final timeStr = reminder['reminder_time'] ?? '09:00:00';
      try {
        final parts = timeStr.split(':');
        if (parts.length >= 2) {
          _selectedTime = TimeOfDay(
            hour: int.parse(parts[0]),
            minute: int.parse(parts[1]),
          );
        }
      } catch (e) {
        _selectedTime = const TimeOfDay(hour: 9, minute: 0);
      }
    });
    
    // Show edit modal (reuse add reminder modal structure)
    _showAddReminderModal(isEdit: true);
  }

  void _showToast(String message, {required bool isError}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? Colors.red : Colors.green,
        duration: const Duration(seconds: 3),
      ),
    );
  }


  void _showMedicationDetails(Map<String, dynamic> reminder) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => Container(
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  reminder['medication_name'] ?? 'Medication Details',
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
            const SizedBox(height: 16),
            _buildDetailRow('Frequency', reminder['frequency'] ?? 'N/A'),
            _buildDetailRow('Time', _formatTimeFromString(reminder['reminder_time'] ?? '09:00:00')),
            if (reminder['dosage'] != null)
              _buildDetailRow('Dosage', reminder['dosage'].toString()),
            if (reminder['missed_doses'] != null && reminder['missed_doses'] > 0)
              _buildDetailRow('Missed Doses', reminder['missed_doses'].toString()),
          ],
        ),
      ),
    );
  }

  Widget _buildDetailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 14,
              color: Colors.grey[600],
            ),
          ),
          Text(
            value,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  void _showAlreadyTakenModal(BuildContext context, String? nextReminderMessage) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Already taken'),
        content: Text(
          nextReminderMessage ??
              'You have already marked this medication as taken for today.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  void _showInfoModal(BuildContext context, String message) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Information'),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  void _showAddReminderModal({bool isEdit = false}) {
    if (!mounted || _controllersDisposed) return;
    
    if (!isEdit) {
      // Reset form for new reminder
      _medicationName = '';
      _medicationNameController.clear();
      _dosageController.clear();
      _specialInstructionsController.clear();
      _selectedFrequency = 'daily';
      _selectedTime = const TimeOfDay(hour: 9, minute: 0);
      _selectedSoundPreference = 'default';
      _isActive = true;
      _browserNotifications = true;
      _selectedPrescriptionId = null;
      _editingReminder = null;
    }
    // If isEdit, form is already populated in _showEditReminderModal
    
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => Container(
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.9,
        ),
        child: Form(
          key: _formKey,
          child: Column(
            children: [
              // Handle bar
              Container(
                margin: const EdgeInsets.only(top: 12),
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey[300],
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              
              // Header
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 20),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      isEdit ? 'Edit Medication Reminder' : 'Add Medication Reminder',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF1A1A1A),
                        letterSpacing: -0.5,
                      ),
                    ),
                    IconButton(
                      icon: Icon(Icons.close),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
              ),
              Divider(height: 1, color: Colors.grey[200]),
              // Form content
              Expanded(
                child: ListView(
                  padding: EdgeInsets.fromLTRB(20, 20, 20, 40),
                  children: [
                    // Medication Name
                    _buildMedicationNameField(),
                    SizedBox(height: 16),
                    
                    // Dosage and Frequency Row
                    Row(
                      children: [
                        Expanded(
                          child: _buildDosageField(),
                        ),
                        SizedBox(width: 12),
                        Expanded(
                          child: _buildFrequencyField(),
                        ),
                      ],
                    ),
                    SizedBox(height: 16),
                    
                    // Reminder Time
                    _buildTimeField(),
                    SizedBox(height: 16),
                    
                    // Sound Preference
                    _buildSoundPreferenceField(),
                    SizedBox(height: 16),
                    
                    // Checkboxes
                    _buildCheckboxes(),
                    SizedBox(height: 16),
                    
                    // Special Instructions
                    _buildSpecialInstructionsField(),
                    SizedBox(height: 30),
                    
                    // Submit button
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: _isMarking ? null : (isEdit ? _handleUpdateReminder : _handleAddReminder),
                        style: ElevatedButton.styleFrom(
                          padding: EdgeInsets.symmetric(vertical: 16),
                          backgroundColor: Color(0xFFA31D1D),
                          foregroundColor: Colors.white,
                          elevation: 0,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        child: _isMarking
                            ? SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                                ),
                              )
                            : Text(
                                isEdit ? 'Update Reminder' : 'Create Reminder',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
  
  Widget _buildMedicationNameField() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(
              'Medication Name',
              style: TextStyle(
                fontSize: 12,
                color: Colors.grey[700],
                fontWeight: FontWeight.w500,
              ),
            ),
            const SizedBox(width: 4),
            const Text(
              '*',
              style: TextStyle(color: Colors.red),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Autocomplete<String>(
          optionsBuilder: (TextEditingValue textEditingValue) {
            // Update our tracking variable as user types
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted && !_controllersDisposed && _medicationName != textEditingValue.text) {
                setState(() {
                  _medicationName = textEditingValue.text;
                  _medicationNameController.text = textEditingValue.text;
                });
              }
            });
            
            if (textEditingValue.text.isEmpty) {
              return _prescribedMedications
                  .map((m) => m['medication_name'] as String)
                  .toList();
            }
            return _prescribedMedications
                .map((m) => m['medication_name'] as String)
                .where((name) => name.toLowerCase().contains(
                      textEditingValue.text.toLowerCase(),
                    ))
                .toList();
          },
          onSelected: (String selection) {
            if (!mounted || _controllersDisposed) return;
            setState(() {
              _medicationName = selection;
              _medicationNameController.text = selection;
            });
            final medication = _prescribedMedications.firstWhere(
              (m) => m['medication_name'] == selection,
              orElse: () => {},
            );
            if (medication.isNotEmpty && mounted && !_controllersDisposed) {
              setState(() {
                _dosageController.text = medication['dosage'] ?? '';
                _selectedFrequency = _normalizeFrequency(medication['frequency']?.toString());
                _selectedPrescriptionId = medication['prescription_id']?.toString();
              });
            }
          },
          fieldViewBuilder: (
            BuildContext context,
            TextEditingController textEditingController,
            FocusNode focusNode,
            VoidCallback onFieldSubmitted,
          ) {
            // Initialize controller with current value if needed
            if (_medicationName.isNotEmpty && textEditingController.text.isEmpty) {
              WidgetsBinding.instance.addPostFrameCallback((_) {
                if (mounted && !_controllersDisposed) {
                  textEditingController.text = _medicationName;
                }
              });
            }
            
            return TextFormField(
              controller: textEditingController,
              focusNode: focusNode,
              decoration: InputDecoration(
                labelText: 'Medication Name *',
                hintText: 'Select or type medication name',
              ),
              validator: (value) {
                if (value == null || value.isEmpty || value.trim().isEmpty) {
                  return 'Please enter medication name';
                }
                return null;
              },
              onChanged: (value) {
                if (mounted && !_controllersDisposed) {
                  setState(() {
                    _medicationName = value;
                    _medicationNameController.text = value;
                  });
                }
              },
            );
          },
        ),
        if (_prescribedMedications.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'No prescriptions found. You can type a medication name manually.',
              style: TextStyle(
                fontSize: 12,
                color: Colors.grey[600],
              ),
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'Select from your prescribed medications or type manually',
              style: TextStyle(
                fontSize: 12,
                color: Colors.grey[600],
              ),
            ),
          ),
      ],
    );
  }
  
  Widget _buildDosageField() {
    return TextFormField(
      controller: _dosageController,
      decoration: InputDecoration(
        labelText: 'Dosage',
        hintText: 'e.g., 500mg',
      ),
    );
  }
  
  // Normalize frequency value to match dropdown items
  String _normalizeFrequency(String? frequency) {
    if (frequency == null || frequency.isEmpty) return 'daily';
    
    final normalized = frequency.trim().toLowerCase();
    
    // Map various frequency formats to dropdown values
    if (normalized.contains('once') || normalized == 'daily' || normalized == 'once daily') {
      return 'daily';
    } else if (normalized.contains('twice') || normalized == 'twice daily' || normalized == 'bid') {
      return 'twice daily';
    } else if (normalized.contains('three') || normalized == 'three times daily' || normalized == 'tid') {
      return 'three times daily';
    } else if (normalized.contains('weekly') || normalized == 'weekly') {
      return 'weekly';
    }
    
    // Default to daily if no match
    return 'daily';
  }

  Widget _buildFrequencyField() {
    // Ensure the selected frequency matches one of the dropdown values
    final normalizedFrequency = _normalizeFrequency(_selectedFrequency);
    if (normalizedFrequency != _selectedFrequency) {
      // Update if different (but don't trigger setState in build)
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && normalizedFrequency != _selectedFrequency) {
          setState(() {
            _selectedFrequency = normalizedFrequency;
          });
        }
      });
    }
    
    return DropdownButtonFormField<String>(
      decoration: InputDecoration(labelText: 'Frequency *'),
      value: normalizedFrequency,
      items: const [
        DropdownMenuItem(value: 'daily', child: Text('Daily')),
        DropdownMenuItem(value: 'twice daily', child: Text('Twice Daily')),
        DropdownMenuItem(value: 'three times daily', child: Text('Three Times Daily')),
        DropdownMenuItem(value: 'weekly', child: Text('Weekly')),
      ],
      onChanged: (value) {
        setState(() {
          _selectedFrequency = value ?? 'daily';
        });
      },
      validator: (value) => value == null ? 'Please select frequency' : null,
    );
  }
  
  Widget _buildTimeField() {
    // Use a TextEditingController for time input
    final timeController = TextEditingController(
      text: _formatTime12Hour(_selectedTime),
    );
    
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Info box explaining time customization
        Container(
          padding: EdgeInsets.all(12),
          margin: EdgeInsets.only(bottom: 12),
          decoration: BoxDecoration(
            color: Color(0xFFA31D1D).withOpacity(0.1),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(
              color: Color(0xFFA31D1D).withOpacity(0.3),
              width: 1,
            ),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.info_outline,
                size: 18,
                color: Color(0xFFA31D1D),
              ),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Set a custom time for this medication reminder',
                  style: TextStyle(
                    fontSize: 13,
                    color: Color(0xFFA31D1D),
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
        ),
        TextFormField(
          controller: timeController,
          decoration: InputDecoration(
            labelText: 'Reminder Time *',
            hintText: 'e.g., 9:00 AM or 14:30',
            prefixIcon: Icon(Icons.access_time, color: Color(0xFFA31D1D)),
            suffixIcon: IconButton(
              icon: Icon(Icons.schedule, color: Color(0xFFA31D1D)),
              onPressed: () async {
                final TimeOfDay? picked = await showTimePicker(
                  context: context,
                  initialTime: _selectedTime,
                  builder: (context, child) {
                    return MediaQuery(
                      data: MediaQuery.of(context).copyWith(alwaysUse24HourFormat: false),
                      child: child!,
                    );
                  },
                );
                if (picked != null) {
                  setState(() {
                    _selectedTime = picked;
                    timeController.text = _formatTime12Hour(picked);
                  });
                }
              },
            ),
            helperText: 'Each medication can have a different reminder time. Tap the clock icon or type your preferred time (e.g., 9:00 AM, 2:30 PM). Default is 9:00 AM but you can change it.',
            helperMaxLines: 3,
            focusedBorder: OutlineInputBorder(
              borderSide: BorderSide(color: Color(0xFFA31D1D), width: 2),
              borderRadius: BorderRadius.circular(8),
            ),
            enabledBorder: OutlineInputBorder(
              borderSide: BorderSide(color: Color(0xFFA31D1D).withOpacity(0.5), width: 1.5),
              borderRadius: BorderRadius.circular(8),
            ),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(8),
            ),
          ),
          validator: (value) {
            if (value == null || value.isEmpty) {
              return 'Please enter reminder time';
            }
            // Try to parse the time
            final time = _parseTimeInput(value);
            if (time == null) {
              return 'Please enter a valid time (e.g., 9:00 AM or 14:30)';
            }
            return null;
          },
          onChanged: (value) {
            // Parse the input and update _selectedTime
            final time = _parseTimeInput(value);
            if (time != null) {
              setState(() {
                _selectedTime = time;
              });
            }
          },
          onSaved: (value) {
            if (value != null && value.isNotEmpty) {
              final time = _parseTimeInput(value);
              if (time != null) {
                _selectedTime = time;
              }
            }
          },
        ),
      ],
    );
  }
  
  // Helper method to parse time input (supports both 12-hour and 24-hour formats)
  TimeOfDay? _parseTimeInput(String input) {
    if (input.isEmpty) return null;
    
    try {
      // Remove whitespace and convert to uppercase
      final cleaned = input.trim().toUpperCase();
      
      // Try to parse 12-hour format (e.g., "9:00 AM", "2:30 PM")
      final amPmMatch = RegExp(r'(\d{1,2}):(\d{2})\s*(AM|PM)').firstMatch(cleaned);
      if (amPmMatch != null) {
        var hour = int.parse(amPmMatch.group(1)!);
        final minute = int.parse(amPmMatch.group(2)!);
        final period = amPmMatch.group(3)!;
        
        if (minute < 0 || minute >= 60) return null;
        
        if (period == 'PM' && hour != 12) {
          hour += 12;
        } else if (period == 'AM' && hour == 12) {
          hour = 0;
        }
        
        if (hour >= 0 && hour < 24) {
          return TimeOfDay(hour: hour, minute: minute);
        }
      }
      
      // Try to parse 24-hour format (e.g., "09:00", "14:30")
      final time24Match = RegExp(r'(\d{1,2}):(\d{2})').firstMatch(cleaned);
      if (time24Match != null) {
        final hour = int.parse(time24Match.group(1)!);
        final minute = int.parse(time24Match.group(2)!);
        
        if (hour >= 0 && hour < 24 && minute >= 0 && minute < 60) {
          return TimeOfDay(hour: hour, minute: minute);
        }
      }
      
      // Try to parse simple format (e.g., "9", "14")
      final simpleMatch = RegExp(r'^(\d{1,2})$').firstMatch(cleaned);
      if (simpleMatch != null) {
        final hour = int.parse(simpleMatch.group(1)!);
        if (hour >= 0 && hour < 24) {
          return TimeOfDay(hour: hour, minute: 0);
        }
      }
      
      return null;
    } catch (e) {
      return null;
    }
  }
  
  String _formatTime12Hour(TimeOfDay time) {
    final hour = time.hour == 0 
        ? 12 
        : time.hour > 12 
            ? time.hour - 12 
            : time.hour;
    final minute = time.minute.toString().padLeft(2, '0');
    final period = time.hour < 12 ? 'AM' : 'PM';
    return '$hour:$minute $period';
  }
  
  String _formatTime24Hour(TimeOfDay time) {
    return '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}:00';
  }
  
  String _formatTimeFromString(String timeStr) {
    try {
      // Parse time string (HH:MM:SS or HH:MM)
      final parts = timeStr.split(':');
      if (parts.length >= 2) {
        final hour = int.parse(parts[0]);
        final minute = int.parse(parts[1]);
        final hour12 = hour == 0 
            ? 12 
            : hour > 12 
                ? hour - 12 
                : hour;
        final period = hour < 12 ? 'AM' : 'PM';
        return '$hour12:${minute.toString().padLeft(2, '0')} $period';
      }
    } catch (e) {
      // Error formatting time
    }
    return timeStr;
  }
  
  Widget _buildSoundPreferenceField() {
    return DropdownButtonFormField<String>(
      decoration: InputDecoration(labelText: 'Sound Preference'),
      value: _selectedSoundPreference,
      items: const [
        DropdownMenuItem(value: 'default', child: Text('Default')),
        DropdownMenuItem(value: 'gentle', child: Text('Gentle')),
        DropdownMenuItem(value: 'urgent', child: Text('Urgent')),
      ],
      onChanged: (value) {
        setState(() {
          _selectedSoundPreference = value ?? 'default';
        });
      },
    );
  }
  
  Widget _buildCheckboxes() {
    return Column(
      children: [
        CheckboxListTile(
          title: Text('Enable browser notifications'),
          value: _browserNotifications,
          onChanged: (value) {
            setState(() {
              _browserNotifications = value ?? true;
            });
          },
          activeColor: Color(0xFFA31D1D),
          contentPadding: EdgeInsets.zero,
        ),
        CheckboxListTile(
          title: Text('Active'),
          value: _isActive,
          onChanged: (value) {
            setState(() {
              _isActive = value ?? true;
            });
          },
          activeColor: Color(0xFFA31D1D),
          contentPadding: EdgeInsets.zero,
        ),
      ],
    );
  }
  
  Widget _buildSpecialInstructionsField() {
    return TextFormField(
      controller: _specialInstructionsController,
      decoration: InputDecoration(
        labelText: 'Special Instructions (Optional)',
        hintText: 'Enter any special instructions...',
      ),
      maxLines: 3,
    );
  }
  
  Future<void> _handleAddReminder() async {
    if (!mounted || _controllersDisposed) return;
    
    // Validate form first
    if (!_formKey.currentState!.validate()) {
      return;
    }
    
    // Check both the controller and the state variable
    final medicationName = _medicationName.trim().isNotEmpty 
        ? _medicationName.trim() 
        : _medicationNameController.text.trim();
    
    if (medicationName.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please enter a medication name'),
          backgroundColor: Colors.red,
        ),
      );
      return;
    }
    
    // Ensure patientId is loaded
    if (_patientId == null) {
      await _loadUserInfo();
      
      if (_patientId == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Patient ID not found. Please login again.'),
            backgroundColor: Colors.red,
            duration: Duration(seconds: 3),
          ),
        );
        return;
      }
    }
    
    setState(() => _isMarking = true);
    
    // Format time as 24-hour format for backend (HH:MM:SS)
    final timeStr = _formatTime24Hour(_selectedTime);
    
    // Ensure dosage is not null - use empty string if not provided (backend will handle it)
    final dosageValue = _dosageController.text.trim().isEmpty 
        ? '' 
        : _dosageController.text.trim();
    
    final reminderData = {
      'medication_name': medicationName,
      'dosage': dosageValue,
      'frequency': _selectedFrequency,
      'reminder_time': timeStr,
      'active': _isActive,
      'browser_notifications': _browserNotifications,
      'sound_preference': _selectedSoundPreference,
      'special_instructions': _specialInstructionsController.text.trim().isEmpty 
          ? null 
          : _specialInstructionsController.text.trim(),
      'patient_id': _patientId,
      if (_selectedPrescriptionId != null && _selectedPrescriptionId!.isNotEmpty) 
        'prescription_id': _selectedPrescriptionId,
    };
    
    try {
      final result = await ApiService.createMedicationReminder(reminderData);
      
      if (!mounted) return;
      
      if (result['success'] == true) {
        // Close modal first
        if (mounted && Navigator.canPop(context)) {
          Navigator.pop(context);
        }
        
        // Reset form state
        if (mounted && !_controllersDisposed) {
          setState(() {
            _medicationName = '';
            _medicationNameController.clear();
            _dosageController.clear();
            _specialInstructionsController.clear();
            _selectedFrequency = 'daily';
            _selectedTime = const TimeOfDay(hour: 9, minute: 0);
            _selectedSoundPreference = 'default';
            _isActive = true;
            _browserNotifications = true;
            _selectedPrescriptionId = null;
            _editingReminder = null;
            _isMarking = false;
          });
        }
        
        // Reload reminders to show the new one
        if (mounted) {
          await _loadReminders();
        }
        
        // Show success message
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Row(
                children: [
                  Icon(Icons.check_circle, color: Colors.white),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text('Reminder created successfully! The clock icon will appear in your reminders list.'),
                  ),
                ],
              ),
              backgroundColor: Colors.green,
              duration: const Duration(seconds: 3),
            ),
          );
        }
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Row(
                children: [
                  Icon(Icons.error_outline, color: Colors.white, size: 20),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      result['message'] ?? 'Failed to create reminder. Please try again.',
                      style: TextStyle(fontSize: 14),
                    ),
                  ),
                ],
              ),
              backgroundColor: Colors.red,
              duration: const Duration(seconds: 4),
              action: SnackBarAction(
                label: 'Retry',
                textColor: Colors.white,
                onPressed: () {
                  _handleAddReminder();
                },
              ),
            ),
          );
        }
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Row(
            children: [
              Icon(Icons.error_outline, color: Colors.white, size: 20),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Connection error: ${e.toString()}\n\nPlease check:\n1. Your internet connection\n2. Backend server is running',
                  style: TextStyle(fontSize: 13),
                ),
              ),
            ],
          ),
          backgroundColor: Colors.red,
          duration: const Duration(seconds: 5),
          action: SnackBarAction(
            label: 'Retry',
            textColor: Colors.white,
            onPressed: () {
              _handleAddReminder();
            },
          ),
        ),
      );
    } finally {
      if (mounted) {
        setState(() => _isMarking = false);
      }
    }
  }
  
}
