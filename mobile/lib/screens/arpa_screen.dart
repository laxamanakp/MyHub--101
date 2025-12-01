import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:convert';
import '../services/api_service.dart';

// Brand Colors
const Color primaryColor = Color(0xFFD84040);
const Color primaryDarkColor = Color(0xFFA31D1D);
const Color accentColor = Color(0xFFECDCBF);
const Color backgroundColor = Color(0xFFF8F2DE);

class ARPAScreen extends StatefulWidget {
  const ARPAScreen({Key? key}) : super(key: key);

  @override
  State<ARPAScreen> createState() => _ARPAScreenState();
}

class _ARPAScreenState extends State<ARPAScreen> {
  Map<String, dynamic>? _currentScore;
  List<dynamic> _history = [];
  bool _isLoading = true;
  bool _isRefreshing = false;
  String? _patientId;
  String? _userRole;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _loadCurrentUser();
  }

  Future<void> _loadCurrentUser() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      String? patientId;
      String? userRole;
      
      if (userStr != null) {
        final user = jsonDecode(userStr);
        userRole = user['role']?.toLowerCase();
        
        // If user is a patient, get their patient_id
        if (userRole == 'patient') {
          patientId = user['patient_id']?.toString() ?? 
                     user['patient']?['patient_id']?.toString();
        }
      }
      
      // If not found in local storage, try API
      if (patientId == null || userRole == null) {
        final result = await ApiService.getCurrentUser();
        if (result['success'] == true && result['user'] != null) {
          final user = result['user'];
          userRole = user['role']?.toLowerCase();
          
          if (userRole == 'patient') {
            patientId = user['patient']?['patient_id']?.toString() ?? 
                        user['patient_id']?.toString();
          }
        }
      }
      
      // If still not found and user is a patient, try profile endpoint
      if (userRole == 'patient' && patientId == null) {
        final profileResult = await ApiService.getPatientProfile();
        if (profileResult['success'] == true && profileResult['patient'] != null) {
          patientId = profileResult['patient']['patient_id']?.toString();
        }
      }
      
      setState(() {
        _patientId = patientId;
        _userRole = userRole;
      });
      
      // Load ARPA data after getting patient ID
      await _loadARPAData();
    } catch (e) {
      setState(() {
        _isLoading = false;
        _errorMessage = 'Failed to load user data';
      });
    }
  }

  Future<void> _loadARPAData() async {
    if (!_isRefreshing) {
      setState(() {
        _isLoading = true;
        _errorMessage = null;
      });
    }
    
    try {
      if (_patientId == null) {
        setState(() {
          _isLoading = false;
          _errorMessage = 'Patient ID not found';
        });
        return;
      }

      // Load current ARPA score
      final scoreResult = await ApiService.getARPAScore(_patientId!);
      if (scoreResult['success'] == true && scoreResult['data'] != null) {
        setState(() {
          _currentScore = scoreResult['data'];
        });
      }

      // Load ARPA history
      final historyResult = await ApiService.getARPAHistory(_patientId!, limit: 20);
      if (historyResult['success'] == true) {
        setState(() {
          _history = historyResult['data'] ?? [];
        });
      }

      setState(() {
        _isLoading = false;
        _isRefreshing = false;
      });
    } catch (e) {
      setState(() {
        _isLoading = false;
        _isRefreshing = false;
        _errorMessage = 'Failed to load ARPA data: ${e.toString()}';
      });
    }
  }

  Color _getRiskColor(String? riskLevel) {
    switch (riskLevel?.toUpperCase()) {
      case 'HIGH':
        return Color(0xFFEF4444); // Red
      case 'MEDIUM-HIGH':
        return Color(0xFFF59E0B); // Orange
      case 'MEDIUM':
        return Color(0xFFFBBF24); // Yellow
      case 'LOW-MEDIUM':
        return Color(0xFF3B82F6); // Blue
      case 'LOW':
        return Color(0xFF10B981); // Green
      default:
        return Colors.grey;
    }
  }

  String _getRiskMessage(String? riskLevel) {
    switch (riskLevel?.toUpperCase()) {
      case 'HIGH':
        return 'Immediate intervention required';
      case 'MEDIUM-HIGH':
        return 'Schedule follow-up within 2 weeks';
      case 'MEDIUM':
        return 'Schedule follow-up, review adherence';
      case 'LOW-MEDIUM':
        return 'Continue monitoring';
      case 'LOW':
        return 'Low risk, routine care';
      default:
        return 'Risk assessment pending';
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text(
          'ARPA Risk Score',
          style: TextStyle(fontWeight: FontWeight.w600, fontSize: 20),
        ),
        backgroundColor: primaryColor,
        elevation: 0,
        centerTitle: true,
        actions: [
          if (_userRole != null && ['admin', 'physician', 'nurse', 'case_manager'].contains(_userRole))
            IconButton(
              icon: Icon(Icons.refresh),
              onPressed: () async {
                if (_patientId != null) {
                  setState(() => _isRefreshing = true);
                  final result = await ApiService.calculateARPAScore(_patientId!);
                  if (result['success'] == true) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text('ARPA score recalculated successfully'),
                        backgroundColor: primaryColor,
                      ),
                    );
                    await _loadARPAData();
                  } else {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(result['message'] ?? 'Failed to recalculate'),
                        backgroundColor: Colors.red,
                      ),
                    );
                    setState(() => _isRefreshing = false);
                  }
                }
              },
            ),
        ],
      ),
      body: _isLoading && !_isRefreshing
          ? Center(
              child: CircularProgressIndicator(
                valueColor: AlwaysStoppedAnimation<Color>(primaryColor),
              ),
            )
          : _errorMessage != null
              ? Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.error_outline, size: 64, color: primaryDarkColor),
                        SizedBox(height: 16),
                        Text(
                          _errorMessage!,
                          style: TextStyle(
                            fontSize: 16,
                            color: primaryDarkColor,
                          ),
                          textAlign: TextAlign.center,
                        ),
                        SizedBox(height: 24),
                        ElevatedButton(
                          onPressed: _loadARPAData,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: primaryColor,
                            foregroundColor: Colors.white,
                          ),
                          child: Text('Retry'),
                        ),
                      ],
                    ),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _loadARPAData,
                  color: primaryColor,
                  child: SingleChildScrollView(
                    physics: AlwaysScrollableScrollPhysics(),
                    padding: EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (_currentScore != null) ...[
                          _buildCurrentScoreCard(),
                          SizedBox(height: 20),
                        ] else ...[
                          _buildNoScoreCard(),
                          SizedBox(height: 20),
                        ],
                        _buildHistorySection(),
                      ],
                    ),
                  ),
                ),
    );
  }

  Widget _buildCurrentScoreCard() {
    // Safely convert score to double (handles both string and number types)
    final scoreValue = _currentScore?['score'];
    final score = scoreValue is num 
        ? scoreValue.toDouble() 
        : (scoreValue is String 
            ? double.tryParse(scoreValue) ?? 0.0 
            : 0.0);
    final riskLevel = _currentScore?['risk_level'] ?? 'UNKNOWN';
    final riskColor = _getRiskColor(riskLevel);
    final riskMessage = _getRiskMessage(riskLevel);
    final calculatedOn = _currentScore?['calculated_on'] != null
        ? DateFormat('MMM d, y').format(DateTime.parse(_currentScore!['calculated_on']))
        : 'N/A';
    final recommendations = _currentScore?['recommendations'] ?? 'No specific recommendations at this time.';

    return Container(
      padding: EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.08),
            blurRadius: 12,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Current Risk Score',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: primaryDarkColor,
                ),
              ),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: riskColor.withOpacity(0.15),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  riskLevel,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: riskColor,
                  ),
                ),
              ),
            ],
          ),
          SizedBox(height: 24),
          Center(
            child: Stack(
              alignment: Alignment.center,
              children: [
                SizedBox(
                  width: 150,
                  height: 150,
                  child: CircularProgressIndicator(
                    value: (score / 100).clamp(0.0, 1.0),
                    strokeWidth: 12,
                    valueColor: AlwaysStoppedAnimation<Color>(riskColor),
                    backgroundColor: Colors.grey[200],
                  ),
                ),
                Column(
                  children: [
                    Text(
                      score.toStringAsFixed(1),
                      style: TextStyle(
                        fontSize: 36,
                        fontWeight: FontWeight.bold,
                        color: riskColor,
                      ),
                    ),
                    Text(
                      'out of 100',
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey[600],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          SizedBox(height: 24),
          Container(
            padding: EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: riskColor.withOpacity(0.1),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: riskColor.withOpacity(0.3)),
            ),
            child: Row(
              children: [
                Icon(Icons.info_outline, color: riskColor, size: 24),
                SizedBox(width: 12),
                Expanded(
                  child: Text(
                    riskMessage,
                    style: TextStyle(
                      fontSize: 14,
                      color: primaryDarkColor,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ),
          SizedBox(height: 20),
          Divider(),
          SizedBox(height: 16),
          Text(
            'Recommendations',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: primaryDarkColor,
            ),
          ),
          SizedBox(height: 12),
          Text(
            recommendations,
            style: TextStyle(
              fontSize: 14,
              color: Colors.grey[700],
              height: 1.5,
            ),
          ),
          SizedBox(height: 16),
          Row(
            children: [
              Icon(Icons.calendar_today, size: 16, color: Colors.grey[600]),
              SizedBox(width: 8),
              Text(
                'Calculated on: $calculatedOn',
                style: TextStyle(
                  fontSize: 12,
                  color: Colors.grey[600],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildNoScoreCard() {
    return Container(
      padding: EdgeInsets.all(32),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.08),
            blurRadius: 12,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        children: [
          Icon(Icons.assessment_outlined, size: 64, color: Colors.grey[400]),
          SizedBox(height: 16),
          Text(
            'No ARPA Score Available',
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.bold,
              color: primaryDarkColor,
            ),
          ),
          SizedBox(height: 8),
          Text(
            'Your risk score will be calculated automatically when relevant health data is available.',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 14,
              color: Colors.grey[600],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHistorySection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Score History',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: primaryDarkColor,
          ),
        ),
        SizedBox(height: 16),
        if (_history.isEmpty)
          Container(
            padding: EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: Colors.grey[50],
              borderRadius: BorderRadius.circular(16),
            ),
            child: Center(
              child: Text(
                'No history available',
                style: TextStyle(
                  fontSize: 14,
                  color: Colors.grey[600],
                ),
              ),
            ),
          )
        else
          ..._history.map((record) => _buildHistoryCard(record)).toList(),
      ],
    );
  }

  Widget _buildHistoryCard(Map<String, dynamic> record) {
    // Safely convert score to double (handles both string and number types)
    final scoreValue = record['score'];
    final score = scoreValue is num 
        ? scoreValue.toDouble() 
        : (scoreValue is String 
            ? double.tryParse(scoreValue) ?? 0.0 
            : 0.0);
    final riskLevel = record['risk_level'] ?? 'UNKNOWN';
    final riskColor = _getRiskColor(riskLevel);
    final calculatedOn = record['calculated_on'] != null
        ? DateFormat('MMM d, y • h:mm a').format(DateTime.parse(record['calculated_on']))
        : 'N/A';

    return Container(
      margin: EdgeInsets.only(bottom: 12),
      padding: EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.grey[200]!),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 8,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          Container(
            width: 60,
            height: 60,
            decoration: BoxDecoration(
              color: riskColor.withOpacity(0.15),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Center(
              child: Text(
                score.toStringAsFixed(0),
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.bold,
                  color: riskColor,
                ),
              ),
            ),
          ),
          SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: riskColor.withOpacity(0.15),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        riskLevel,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: riskColor,
                        ),
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 6),
                Text(
                  calculatedOn,
                  style: TextStyle(
                    fontSize: 12,
                    color: Colors.grey[600],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

