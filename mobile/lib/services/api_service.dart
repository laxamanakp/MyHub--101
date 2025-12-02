import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter/foundation.dart' show kIsWeb;

class ApiService {
  // Base URL configuration
  // 
  // IMPORTANT: Change this URL based on your setup:
  // - Web: 'http://localhost:5000/api'
  // - Android Emulator: 'http://10.0.2.2:5000/api'
  // - iOS Simulator: 'http://localhost:5000/api'
  // - Physical Device: Use your computer's IP, e.g., 'http://192.168.1.6:5000/api'
  // 
  // To find your computer's IP:
  // - Windows: Run 'ipconfig' in Command Prompt and look for IPv4 Address
  // - Mac/Linux: Run 'ifconfig' in Terminal
  static String get baseUrl {
    // Check if running on web
    if (kIsWeb) {
      return 'http://localhost:5000/api';
    }
    
    // For mobile platforms, use IP address for network access
    // Replace 192.168.1.6 with your actual local IP address
    // This allows the mobile app to connect via network
    return 'http://192.168.1.6:5000/api';
    
    // Alternative configurations:
    // For Android Emulator, use:
    // return 'http://10.0.2.2:5000/api';
    
    // For iOS Simulator, use:
    // return 'http://localhost:5000/api';
  }
  
  static const FlutterSecureStorage _storage = FlutterSecureStorage();
  
  // Get auth token
  static Future<String?> getToken() async {
    return await _storage.read(key: 'token');
  }
  
  // Save auth token
  static Future<void> saveToken(String token) async {
    await _storage.write(key: 'token', value: token);
  }
  
  // Remove auth token
  static Future<void> removeToken() async {
    await _storage.delete(key: 'token');
  }
  
  // Get headers with auth token
  static Future<Map<String, String>> getHeaders() async {
    final token = await getToken();
    return {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }
  
  // Login
  static Future<Map<String, dynamic>> login(String username, String password, {String role = 'patient'}) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'username': username,
          'password': password,
          'role': role,
        }),
      );
      
      final data = jsonDecode(response.body);
      
      if (data['success'] == true && data['token'] != null) {
        await saveToken(data['token']);
        return {'success': true, 'user': data['user'], 'token': data['token']};
      }
      
      return {'success': false, 'message': data['message'] ?? 'Login failed'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Register
  static Future<Map<String, dynamic>> register(Map<String, dynamic> patientData) async {
    try {
      final response = await http.post(
        Uri.parse('$baseUrl/auth/register'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(patientData),
      );
      
      final data = jsonDecode(response.body);
      
      if (data['success'] == true && data['token'] != null) {
        await saveToken(data['token']);
        return {'success': true, 'user': data['user'], 'token': data['token']};
      }
      
      return {'success': false, 'message': data['message'] ?? 'Registration failed'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get current user
  static Future<Map<String, dynamic>> getCurrentUser() async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/auth/me'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'user': data['user']};
      }
      
      return {'success': false, 'message': 'Failed to get user info'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get appointment by ID
  static Future<Map<String, dynamic>> getAppointmentById(String appointmentId) async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/appointments/$appointmentId'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      String errorMessage = 'Failed to fetch appointment';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Confirm appointment
  static Future<Map<String, dynamic>> confirmAppointment(String appointmentId) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/appointments/$appointmentId/confirm'),
        headers: headers,
      );
      
      if (response.statusCode == 200 || response.statusCode == 201) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      String errorMessage = 'Failed to confirm appointment';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get appointments
  static Future<Map<String, dynamic>> getAppointments({String? date}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/appointments';
      if (date != null) {
        url = '$baseUrl/appointments/date/$date';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? []};
      }
      
      // Handle different error status codes
      String errorMessage = 'Failed to fetch appointments';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {
        // If response body is not JSON, use default message
      }
      
      // Handle authentication errors
      if (response.statusCode == 401) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Authentication required. Please login again.'
        };
      }
      
      // Handle forbidden errors
      if (response.statusCode == 403) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Access denied. Invalid or expired token.'
        };
      }
      
      // Handle bad request errors
      if (response.statusCode == 400) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Invalid request. Please check your input.'
        };
      }
      
      // Handle not found errors
      if (response.statusCode == 404) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Appointments endpoint not found.'
        };
      }
      
      return {
        'success': false, 
        'message': '$errorMessage (Status: ${response.statusCode})'
      };
    } catch (e) {
      // Handle network errors
      if (e.toString().contains('Failed host lookup') || e.toString().contains('SocketException')) {
        return {
          'success': false, 
          'message': 'Network error: Cannot connect to server. Please check your internet connection.'
        };
      }
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Check availability
  static Future<Map<String, dynamic>> checkAvailability({
    required String facilityId,
    String? providerId,
    required String scheduledStart,
    required String scheduledEnd,
  }) async {
    try {
      final headers = await getHeaders();
      final params = {
        'facility_id': facilityId,
        'scheduled_start': scheduledStart,
        'scheduled_end': scheduledEnd,
      };
      if (providerId != null) {
        params['provider_id'] = providerId;
      }
      
      final uri = Uri.parse('$baseUrl/appointments/availability/check').replace(queryParameters: params);
      final response = await http.get(uri, headers: headers);
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      return {'success': false, 'message': 'Failed to check availability'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get availability slots (like web frontend)
  static Future<Map<String, dynamic>> getAvailabilitySlots({
    String? facilityId,
    String? providerId,
    String? date,
    String? dateFrom,
    String? dateTo,
    String? status,
  }) async {
    try {
      final headers = await getHeaders();
      final params = <String, String>{};
      
      if (facilityId != null) params['facility_id'] = facilityId;
      if (providerId != null) params['provider_id'] = providerId;
      if (date != null) params['date'] = date;
      if (dateFrom != null) params['date_from'] = dateFrom;
      if (dateTo != null) params['date_to'] = dateTo;
      if (status != null) params['status'] = status;
      
      final uri = Uri.parse('$baseUrl/appointments/availability/slots').replace(queryParameters: params);
      print('Fetching availability slots from: $uri');
      final response = await http.get(uri, headers: headers);
      
      print('Availability slots response status: ${response.statusCode}');
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        print('Availability slots response data: ${data['success']}, count: ${(data['data'] ?? []).length}');
        
        if (data['success'] == true) {
          return {'success': true, 'data': data['data'] ?? []};
        } else {
          return {
            'success': false, 
            'message': data['message'] ?? 'Failed to fetch availability slots'
          };
        }
      }
      
      // Try to parse error message
      String errorMessage = 'Failed to fetch availability slots';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {
        errorMessage = 'HTTP ${response.statusCode}: ${response.reasonPhrase}';
      }
      
      print('Error fetching availability slots: $errorMessage');
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      print('Exception fetching availability slots: $e');
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Create appointment request (for patients)
  static Future<Map<String, dynamic>> createAppointmentRequest(Map<String, dynamic> requestData) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/appointment-requests'),
        headers: headers,
        body: jsonEncode(requestData),
      );
      
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      String errorMessage = 'Failed to create appointment request';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      if (e.toString().contains('Failed host lookup') || e.toString().contains('SocketException')) {
        return {
          'success': false, 
          'message': 'Network error: Cannot connect to server. Please check your internet connection.'
        };
      }
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Create appointment (for staff users)
  static Future<Map<String, dynamic>> createAppointment(Map<String, dynamic> appointmentData) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/appointments'),
        headers: headers,
        body: jsonEncode(appointmentData),
      );
      
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      // Handle different error status codes
      String errorMessage = 'Failed to create appointment';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {
        // If response body is not JSON, use default message
      }
      
      // Handle authentication errors
      if (response.statusCode == 401) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Authentication required. Please login again.'
        };
      }
      
      // Handle forbidden errors
      if (response.statusCode == 403) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Access denied. Invalid or expired token.'
        };
      }
      
      // Handle bad request errors (validation errors)
      if (response.statusCode == 400) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Invalid request. Please check all required fields are filled.'
        };
      }
      
      // Handle not found errors
      if (response.statusCode == 404) {
        return {
          'success': false, 
          'message': errorMessage.isNotEmpty ? errorMessage : 'Patient, facility, or provider not found.'
        };
      }
      
      return {
        'success': false, 
        'message': '$errorMessage (Status: ${response.statusCode})'
      };
    } catch (e) {
      // Handle network errors
      if (e.toString().contains('Failed host lookup') || e.toString().contains('SocketException')) {
        return {
          'success': false, 
          'message': 'Network error: Cannot connect to server. Please check your internet connection.'
        };
      }
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get patients
  static Future<Map<String, dynamic>> getPatients() async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/patients?status=active'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['patients'] ?? data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch patients'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get facilities
  static Future<Map<String, dynamic>> getFacilities() async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/facilities'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch facilities'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get providers (physicians/doctors)
  static Future<Map<String, dynamic>> getProviders({String? facilityId}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/users/providers';
      if (facilityId != null) {
        url += '?facility_id=$facilityId';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data['success'] && data['providers'] != null) {
          return {'success': true, 'data': data['providers']};
        }
        return {'success': true, 'data': []};
      }
      
      // Fallback to old endpoint for backward compatibility
      if (response.statusCode == 404 || response.statusCode == 403) {
        // Try old endpoint
        final oldResponse = await http.get(
          Uri.parse('$baseUrl/users'),
          headers: headers,
        );
        
        if (oldResponse.statusCode == 200) {
          final oldData = jsonDecode(oldResponse.body);
          List providers = [];
          if (oldData['success'] && oldData['users']) {
            providers = (oldData['users'] as List).where((u) => 
              u['role']?.toLowerCase() == 'physician'
            ).toList();
          }
          return {'success': true, 'data': providers};
        }
      }
      
      return {'success': false, 'message': 'Failed to fetch providers'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get prescriptions
  static Future<Map<String, dynamic>> getPrescriptions({String? patientId}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/prescriptions';
      if (patientId != null) {
        url += '?patient_id=$patientId';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['prescriptions'] ?? data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch prescriptions'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get prescription by ID with items
  static Future<Map<String, dynamic>> getPrescriptionWithItems(String prescriptionId) async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/prescriptions/$prescriptionId'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? data};
      }
      
      return {'success': false, 'message': 'Failed to fetch prescription'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get lab results
  static Future<Map<String, dynamic>> getLabResults({String? patientId}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/lab-results';
      if (patientId != null) {
        url += '?patient_id=$patientId';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['results'] ?? data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch lab results'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get lab orders
  static Future<Map<String, dynamic>> getLabOrders({String? patientId}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/lab-orders';
      if (patientId != null) {
        url += '?patient_id=$patientId';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['orders'] ?? data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch lab orders'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get medication reminders
  static Future<Map<String, dynamic>> getMedicationReminders({String? patientId}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/medication-adherence/reminders';
      if (patientId != null) {
        url += '?patient_id=$patientId';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        // Match frontend behavior: check data.data first, then data.reminders
        if (data['success'] == true) {
          return {
            'success': true, 
            'data': data['data'] ?? data['reminders'] ?? [],
            'reminders': data['reminders'], // Include for compatibility
          };
        }
        return {'success': false, 'message': 'API returned success: false'};
      }
      
      String errorMessage = 'Failed to fetch reminders';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Create medication reminder
  static Future<Map<String, dynamic>> createMedicationReminder(Map<String, dynamic> reminderData) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/medication-adherence/reminders'),
        headers: headers,
        body: jsonEncode(reminderData),
      );
      
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      // Better error handling
      String errorMessage = 'Failed to create reminder';
      try {
        final error = jsonDecode(response.body);
        errorMessage = error['message'] ?? error['error'] ?? errorMessage;
      } catch (_) {
        errorMessage = 'Server error (${response.statusCode})';
      }
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      if (e.toString().contains('Failed host lookup') || e.toString().contains('SocketException')) {
        return {
          'success': false, 
          'message': 'Network error: Cannot connect to server. Please check your internet connection.'
        };
      }
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
  
  // Get patient profile
  static Future<Map<String, dynamic>> getPatientProfile() async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/profile/me'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'patient': data['patient']};
      }
      
      return {'success': false, 'message': 'Failed to fetch profile'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Update patient profile
  static Future<Map<String, dynamic>> updatePatientProfile(String patientId, Map<String, dynamic> patientData) async {
    try {
      final headers = await getHeaders();
      final response = await http.put(
        Uri.parse('$baseUrl/patients/$patientId'),
        headers: headers,
        body: jsonEncode(patientData),
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'patient': data['patient'] ?? data['data']};
      }
      
      String errorMessage = 'Failed to update profile';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Change password
  static Future<Map<String, dynamic>> changePassword(String currentPassword, String newPassword) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/auth/change-password'),
        headers: headers,
        body: jsonEncode({
          'currentPassword': currentPassword,
          'newPassword': newPassword,
        }),
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'message': data['message'] ?? 'Password changed successfully'};
      }
      
      String errorMessage = 'Failed to change password';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get notifications
  static Future<Map<String, dynamic>> getNotifications({String? type}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/notifications';
      // Default to 'all' to match web frontend behavior
      if (type != null) {
        url += '?type=$type';
      } else {
        url += '?type=all';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        
        // Handle the response structure: backend returns { success: true, data: { notifications: [], in_app_messages: [] } }
        List<dynamic> allNotifications = [];
        
        if (data['success'] == true && data['data'] != null) {
          final dataMap = data['data'] as Map<String, dynamic>;
          
          // Process notifications from notifications table
          if (dataMap['notifications'] != null && dataMap['notifications'] is List) {
            final notifs = (dataMap['notifications'] as List).map((notif) {
              // Map notification fields to match in_app_messages format for consistency
              return {
                'message_id': notif['notification_id'],
                'notification_id': notif['notification_id'],
                'subject': notif['title'],
                'title': notif['title'],
                'body': notif['message'],
                'message': notif['message'],
                'type': notif['type'] ?? 'system',
                'payload': notif['payload'],
                'is_read': notif['is_read'] ?? false,
                'read': notif['is_read'] ?? false,
                'created_at': notif['created_at'],
                'sent_at': notif['created_at'],
                'timestamp': notif['created_at'],
              };
            }).toList();
            allNotifications.addAll(notifs);
          }
          
          // Process in-app messages
          if (dataMap['in_app_messages'] != null && dataMap['in_app_messages'] is List) {
            final inAppMessages = (dataMap['in_app_messages'] as List).map((msg) {
              // Ensure consistent field names
              return {
                'message_id': msg['message_id'],
                'notification_id': msg['message_id'],
                'subject': msg['subject'],
                'title': msg['subject'],
                'body': msg['body'],
                'message': msg['body'],
                'type': () {
                  try {
                    if (msg['payload'] == null) return 'system';
                    if (msg['payload'] is String) {
                      final parsed = jsonDecode(msg['payload']);
                      return parsed['type'] ?? 'system';
                    } else if (msg['payload'] is Map) {
                      return msg['payload']['type'] ?? 'system';
                    }
                    return 'system';
                  } catch (e) {
                    return 'system';
                  }
                }(),
                'payload': msg['payload'],
                'is_read': msg['is_read'] ?? false,
                'read': msg['is_read'] ?? false,
                'created_at': msg['sent_at'] ?? msg['created_at'],
                'sent_at': msg['sent_at'] ?? msg['created_at'],
                'timestamp': msg['sent_at'] ?? msg['created_at'],
              };
            }).toList();
            allNotifications.addAll(inAppMessages);
          }
          
          // Filter by type if specified
          if (type == 'in_app') {
            // Only return in-app messages (those with subject field)
            allNotifications = allNotifications.where((n) => n['subject'] != null).toList();
          } else if (type == 'notifications') {
            // Only return notifications (those without subject but with title)
            allNotifications = allNotifications.where((n) => n['title'] != null && n['subject'] == null).toList();
          }
          // If type is 'all' or null, return all notifications
        } else if (data['data'] is List) {
          // Fallback: direct array response
          allNotifications = data['data'];
        } else if (data['messages'] != null && data['messages'] is List) {
          // Another fallback format
          allNotifications = data['messages'];
        }
        
        // Sort by timestamp (newest first)
        allNotifications.sort((a, b) {
          final dateA = DateTime.tryParse(a['timestamp'] ?? a['created_at'] ?? a['sent_at'] ?? '') ?? DateTime(1970);
          final dateB = DateTime.tryParse(b['timestamp'] ?? b['created_at'] ?? b['sent_at'] ?? '') ?? DateTime(1970);
          return dateB.compareTo(dateA);
        });
        
        return {'success': true, 'data': allNotifications};
      }
      
      String errorMessage = 'Failed to fetch notifications';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': '$errorMessage (Status: ${response.statusCode})'};
    } catch (e) {
      if (e.toString().contains('Failed host lookup') || e.toString().contains('SocketException')) {
        return {
          'success': false, 
          'message': 'Network error: Cannot connect to server. Please check your internet connection.'
        };
      }
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get unread notification count
  static Future<Map<String, dynamic>> getUnreadNotificationCount() async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/notifications/unread-count'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'count': data['count'] ?? 0};
      }
      
      return {'success': false, 'count': 0};
    } catch (e) {
      return {'success': false, 'count': 0};
    }
  }

  // Mark notification as read
  static Future<Map<String, dynamic>> markNotificationAsRead(String messageId) async {
    try {
      final headers = await getHeaders();
      final response = await http.put(
        Uri.parse('$baseUrl/notifications/$messageId/read'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data};
      }
      
      return {'success': false, 'message': 'Failed to mark notification as read'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Mark all notifications as read
  static Future<Map<String, dynamic>> markAllNotificationsAsRead() async {
    try {
      final headers = await getHeaders();
      final response = await http.put(
        Uri.parse('$baseUrl/notifications/read-all'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data};
      }
      
      return {'success': false, 'message': 'Failed to mark all notifications as read'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Record medication adherence (taken/missed)
  static Future<Map<String, dynamic>> recordMedicationAdherence({
    required String prescriptionId,
    required String patientId,
    required String adherenceDate,
    required bool taken,
    String? missedReason,
  }) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/medication-adherence'),
        headers: headers,
        body: jsonEncode({
          'prescription_id': prescriptionId,
          'patient_id': patientId,
          'adherence_date': adherenceDate,
          'taken': taken,
          if (missedReason != null) 'missed_reason': missedReason,
        }),
      );
      
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      String errorMessage = 'Failed to record medication adherence';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get medication adherence records
  static Future<Map<String, dynamic>> getMedicationAdherence({
    String? patientId,
    String? prescriptionId,
    String? startDate,
    String? endDate,
  }) async {
    try {
      final headers = await getHeaders();
      final params = <String, String>{};
      if (patientId != null) params['patient_id'] = patientId;
      if (prescriptionId != null) params['prescription_id'] = prescriptionId;
      if (startDate != null) params['start_date'] = startDate;
      if (endDate != null) params['end_date'] = endDate;
      
      final uri = Uri.parse('$baseUrl/medication-adherence').replace(queryParameters: params);
      final response = await http.get(uri, headers: headers);
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? [], 'summary': data['summary']};
      }
      
      return {'success': false, 'message': 'Failed to fetch adherence records'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get adherence statistics for a prescription
  static Future<Map<String, dynamic>> getPrescriptionAdherenceStatistics(String prescriptionId) async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/medication-adherence/prescription/$prescriptionId/statistics'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      return {'success': false, 'message': 'Failed to fetch adherence statistics'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Acknowledge medication reminder
  static Future<Map<String, dynamic>> acknowledgeMedicationReminder(String reminderId) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/medication-adherence/reminders/$reminderId/acknowledge'),
        headers: headers,
      );
      
      if (response.statusCode == 200 || response.statusCode == 201) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      String errorMessage = 'Failed to acknowledge reminder';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get patient adherence records
  static Future<Map<String, dynamic>> getPatientAdherence({
    required String patientId,
    String? startDate,
    String? endDate,
  }) async {
    try {
      final headers = await getHeaders();
      final params = <String, String>{};
      if (startDate != null) params['start_date'] = startDate;
      if (endDate != null) params['end_date'] = endDate;
      
      final uri = Uri.parse('$baseUrl/medication-adherence/patient/$patientId').replace(queryParameters: params);
      
      final response = await http.get(uri, headers: headers);
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        
        return {
          'success': true, 
          'data': data['data'] ?? [], 
          'summary': data['summary'] ?? {}
        };
      }
      
      final errorData = jsonDecode(response.body);
      return {
        'success': false, 
        'message': errorData['message'] ?? 'Failed to fetch patient adherence'
      };
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get counseling sessions
  static Future<Map<String, dynamic>> getCounselingSessions({String? patientId}) async {
    try {
      final headers = await getHeaders();
      String url = '$baseUrl/counseling-sessions';
      if (patientId != null) {
        url += '?patient_id=$patientId';
      }
      
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'sessions': data['sessions'] ?? data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch counseling sessions'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Create counseling session
  static Future<Map<String, dynamic>> createCounselingSession(Map<String, dynamic> sessionData) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/counseling-sessions'),
        headers: headers,
        body: jsonEncode(sessionData),
      );
      
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? data};
      }
      
      String errorMessage = 'Failed to create counseling session';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get patient medications (for refill requests)
  static Future<Map<String, dynamic>> getPatientMedications(String patientId) async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/patients/$patientId/medications'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch medications'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get refill requests
  static Future<Map<String, dynamic>> getRefillRequests({String? patientId, String? status}) async {
    try {
      final headers = await getHeaders();
      final params = <String, String>{};
      if (patientId != null) params['patient_id'] = patientId;
      if (status != null) params['status'] = status;
      
      final uri = Uri.parse('$baseUrl/refill-requests').replace(queryParameters: params);
      final response = await http.get(uri, headers: headers);
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch refill requests'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get dispense events for patient
  static Future<Map<String, dynamic>> getDispenseEvents(String patientId) async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/refill-requests/dispense-events/$patientId'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'] ?? []};
      }
      
      return {'success': false, 'message': 'Failed to fetch dispense events'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Calculate remaining pills
  static Future<Map<String, dynamic>> calculateRemainingPills({
    required String patientId,
    required String medicationId,
    String? prescriptionId,
  }) async {
    try {
      final headers = await getHeaders();
      final params = <String, String>{};
      if (prescriptionId != null) params['prescription_id'] = prescriptionId;
      
      final uri = Uri.parse('$baseUrl/refill-requests/calculate-remaining/$patientId/$medicationId')
          .replace(queryParameters: params);
      final response = await http.get(uri, headers: headers);
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      return {'success': false, 'message': 'Failed to calculate remaining pills'};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Submit refill request
  static Future<Map<String, dynamic>> submitRefillRequest(Map<String, dynamic> requestData) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/refill-requests'),
        headers: headers,
        body: jsonEncode(requestData),
      );
      
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      String errorMessage = 'Failed to submit refill request';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Update medication reminder
  static Future<Map<String, dynamic>> updateMedicationReminder(String reminderId, Map<String, dynamic> reminderData) async {
    try {
      final headers = await getHeaders();
      final response = await http.put(
        Uri.parse('$baseUrl/medication-adherence/reminders/$reminderId'),
        headers: headers,
        body: jsonEncode(reminderData),
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data']};
      }
      
      String errorMessage = 'Failed to update reminder';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Delete medication reminder
  static Future<Map<String, dynamic>> deleteMedicationReminder(String reminderId) async {
    try {
      final headers = await getHeaders();
      final response = await http.delete(
        Uri.parse('$baseUrl/medication-adherence/reminders/$reminderId'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data};
      }
      
      String errorMessage = 'Failed to delete reminder';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get current ARPA score for a patient
  static Future<Map<String, dynamic>> getARPAScore(String patientId) async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/arpa/patient/$patientId'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data['success'] == true) {
          return {'success': true, 'data': data['data']};
        }
        return {'success': false, 'message': data['message'] ?? 'No ARPA score available'};
      }
      
      String errorMessage = 'Failed to fetch ARPA score';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Get ARPA score history for a patient
  static Future<Map<String, dynamic>> getARPAHistory(String patientId, {int limit = 10}) async {
    try {
      final headers = await getHeaders();
      final response = await http.get(
        Uri.parse('$baseUrl/arpa/patient/$patientId/history?limit=$limit'),
        headers: headers,
      );
      
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data['success'] == true) {
          return {'success': true, 'data': data['data'] ?? []};
        }
        return {'success': false, 'message': data['message'] ?? 'Failed to fetch ARPA history'};
      }
      
      String errorMessage = 'Failed to fetch ARPA history';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }

  // Manually calculate ARPA score (staff only)
  static Future<Map<String, dynamic>> calculateARPAScore(String patientId) async {
    try {
      final headers = await getHeaders();
      final response = await http.post(
        Uri.parse('$baseUrl/arpa/patient/$patientId/calculate'),
        headers: headers,
      );
      
      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {'success': true, 'data': data['data'], 'message': data['message']};
      }
      
      String errorMessage = 'Failed to calculate ARPA score';
      try {
        final errorData = jsonDecode(response.body);
        errorMessage = errorData['message'] ?? errorMessage;
      } catch (_) {}
      
      return {'success': false, 'message': errorMessage};
    } catch (e) {
      return {'success': false, 'message': 'Connection error: ${e.toString()}'};
    }
  }
}

