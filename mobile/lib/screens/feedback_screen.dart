import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import '../services/api_service.dart';

class FeedbackScreen extends StatefulWidget {
  const FeedbackScreen({Key? key}) : super(key: key);

  @override
  State<FeedbackScreen> createState() => _FeedbackScreenState();
}

class _FeedbackScreenState extends State<FeedbackScreen> with SingleTickerProviderStateMixin {
  final _formKey = GlobalKey<FormState>();
  TabController? _tabController;
  
  String? _patientId;
  String? _selectedFacilityId;
  String? _overallSatisfaction;
  int _staffFriendliness = 0;
  int _waitTime = 0;
  int _facilityCleanliness = 0;
  String? _wouldRecommend;
  String _comments = '';
  
  List<Map<String, dynamic>> _facilities = [];
  List<Map<String, dynamic>> _surveyHistory = [];
  bool _isLoading = false;
  bool _isLoadingHistory = false;
  bool _submitted = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadData();
  }

  @override
  void dispose() {
    _tabController?.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    await _loadPatientId();
    await _loadFacilities();
  }

  Future<void> _loadPatientId() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final userStr = prefs.getString('user');
      if (userStr != null) {
        final user = jsonDecode(userStr);
        setState(() {
          _patientId = user['patient']?['patient_id']?.toString() ?? 
                      user['patient_id']?.toString();
        });
      }
    } catch (e) {
      print('Error loading patient ID: $e');
    }
  }

  Future<void> _loadFacilities() async {
    try {
      final token = await ApiService.getToken();
      if (token == null) return;

      final response = await http.get(
        Uri.parse('${ApiService.baseUrl}/facilities?is_active=1'),
        headers: {'Authorization': 'Bearer $token'},
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data['success'] == true) {
          setState(() {
            _facilities = List<Map<String, dynamic>>.from(data['data'] ?? []);
          });
        }
      }
    } catch (e) {
      print('Error loading facilities: $e');
    }
  }

  Future<void> _loadSurveyHistory() async {
    if (_patientId == null) return;
    
    setState(() => _isLoadingHistory = true);
    try {
      final token = await ApiService.getToken();
      if (token == null) return;

      final response = await http.get(
        Uri.parse('${ApiService.baseUrl}/survey-responses/patient/$_patientId'),
        headers: {'Authorization': 'Bearer $token'},
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        if (data['success'] == true) {
          setState(() {
            _surveyHistory = List<Map<String, dynamic>>.from(data['data'] ?? []);
          });
        }
      }
    } catch (e) {
      print('Error loading survey history: $e');
    } finally {
      setState(() => _isLoadingHistory = false);
    }
  }

  Future<void> _submitSurvey() async {
    if (!_formKey.currentState!.validate()) return;
    
    if (_patientId == null || _overallSatisfaction == null || _wouldRecommend == null) {
      setState(() => _errorMessage = 'Please fill in all required fields');
      return;
    }

    if (_staffFriendliness == 0 || _waitTime == 0 || _facilityCleanliness == 0) {
      setState(() => _errorMessage = 'Please rate all categories');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final token = await ApiService.getToken();
      if (token == null) {
        setState(() {
          _errorMessage = 'Authentication required';
          _isLoading = false;
        });
        return;
      }

      final response = await http.post(
        Uri.parse('${ApiService.baseUrl}/survey-responses'),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({
          'patient_id': _patientId,
          'facility_id': _selectedFacilityId,
          'overall_satisfaction': _overallSatisfaction,
          'staff_friendliness': _staffFriendliness,
          'wait_time': _waitTime,
          'facility_cleanliness': _facilityCleanliness,
          'would_recommend': _wouldRecommend,
          'comments': _comments,
        }),
      );

      final data = jsonDecode(response.body);

      if (response.statusCode == 200 && data['success'] == true) {
        setState(() {
          _submitted = true;
          _overallSatisfaction = null;
          _staffFriendliness = 0;
          _waitTime = 0;
          _facilityCleanliness = 0;
          _wouldRecommend = null;
          _comments = '';
          _selectedFacilityId = null;
        });
        
        Future.delayed(Duration(seconds: 5), () {
          if (mounted) {
            setState(() => _submitted = false);
          }
        });
        
        if (_tabController?.index == 1) {
          _loadSurveyHistory();
        }
      } else {
        setState(() => _errorMessage = data['message'] ?? 'Failed to submit survey');
      }
    } catch (e) {
      setState(() => _errorMessage = 'Failed to submit survey. Please try again.');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_submitted) {
      return Scaffold(
        backgroundColor: Colors.white,
        appBar: AppBar(
          title: Text('Feedback Submitted'),
          backgroundColor: Color(0xFFD84040),
        ),
        body: Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.check_circle, size: 80, color: Colors.green),
                SizedBox(height: 24),
                Text(
                  'Thank You!',
                  style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.bold,
                    color: Colors.green,
                  ),
                ),
                SizedBox(height: 16),
                Text(
                  'Your feedback has been submitted successfully.\nWe appreciate your time!',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 16, color: Colors.grey[700]),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text('Feedback & Survey'),
        backgroundColor: Color(0xFFD84040),
        bottom: TabBar(
          controller: _tabController,
          onTap: (index) {
            if (index == 1) {
              _loadSurveyHistory();
            }
          },
          tabs: [
            Tab(text: 'Submit Feedback'),
            Tab(text: 'History'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _buildSubmitTab(),
          _buildHistoryTab(),
        ],
      ),
    );
  }

  Widget _buildSubmitTab() {
    return SingleChildScrollView(
      padding: EdgeInsets.all(20),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (_errorMessage != null) ...[
              Container(
                padding: EdgeInsets.all(12),
                margin: EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(
                  color: Colors.red[50],
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.red[300]!),
                ),
                child: Row(
                  children: [
                    Icon(Icons.error_outline, color: Colors.red),
                    SizedBox(width: 8),
                    Expanded(child: Text(_errorMessage!, style: TextStyle(color: Colors.red[800]))),
                  ],
                ),
              ),
            ],
            _buildDropdownField(
              'Facility',
              _selectedFacilityId,
              _facilities.map((f) => {'value': f['facility_id'], 'label': f['facility_name']}).toList(),
              (value) => setState(() => _selectedFacilityId = value),
              required: false,
            ),
            SizedBox(height: 20),
            _buildSatisfactionField(),
            SizedBox(height: 20),
            _buildStarRating('Staff Friendliness', _staffFriendliness, (value) => setState(() => _staffFriendliness = value)),
            SizedBox(height: 20),
            _buildStarRating('Wait Time', _waitTime, (value) => setState(() => _waitTime = value)),
            SizedBox(height: 20),
            _buildStarRating('Facility Cleanliness', _facilityCleanliness, (value) => setState(() => _facilityCleanliness = value)),
            SizedBox(height: 20),
            _buildRecommendField(),
            SizedBox(height: 20),
            TextFormField(
              decoration: InputDecoration(
                labelText: 'Additional Comments (Optional)',
                border: OutlineInputBorder(),
              ),
              maxLines: 4,
              onChanged: (value) => setState(() => _comments = value),
            ),
            SizedBox(height: 30),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _isLoading ? null : _submitSurvey,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Color(0xFFD84040),
                  padding: EdgeInsets.symmetric(vertical: 16),
                ),
                child: _isLoading
                    ? CircularProgressIndicator(color: Colors.white)
                    : Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.send),
                          SizedBox(width: 8),
                          Text('Submit Survey', style: TextStyle(fontSize: 16)),
                        ],
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHistoryTab() {
    if (_isLoadingHistory) {
      return Center(child: CircularProgressIndicator());
    }

    if (_surveyHistory.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.history, size: 64, color: Colors.grey[400]),
            SizedBox(height: 16),
            Text('No survey history found', style: TextStyle(color: Colors.grey[600])),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: EdgeInsets.all(16),
      itemCount: _surveyHistory.length,
      itemBuilder: (context, index) {
        final survey = _surveyHistory[index];
        return Card(
          margin: EdgeInsets.only(bottom: 12),
          child: ListTile(
            title: Text('Survey #${index + 1}'),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(height: 8),
                Text('Date: ${survey['created_at']?.toString().split('T')[0] ?? 'N/A'}'),
                Text('Satisfaction: ${survey['overall_satisfaction'] ?? 'N/A'}'),
              ],
            ),
            trailing: Icon(Icons.chevron_right),
            onTap: () {
              // Show survey details
            },
          ),
        );
      },
    );
  }

  Widget _buildDropdownField(String label, String? value, List<Map<String, dynamic>> items, Function(String?) onChanged, {bool required = true}) {
    return DropdownButtonFormField<String>(
      decoration: InputDecoration(
        labelText: label + (required ? ' *' : ''),
        border: OutlineInputBorder(),
      ),
      value: value,
      items: items.map((item) => DropdownMenuItem(
        value: item['value']?.toString(),
        child: Text(item['label'] ?? ''),
      )).toList(),
      onChanged: onChanged,
      validator: required ? (value) => value == null ? 'Please select $label' : null : null,
    );
  }

  Widget _buildSatisfactionField() {
    final options = [
      {'value': 'very_happy', 'label': '😊 Very Happy'},
      {'value': 'happy', 'label': '🙂 Happy'},
      {'value': 'neutral', 'label': '😐 Neutral'},
      {'value': 'unhappy', 'label': '😞 Unhappy'},
      {'value': 'very_unhappy', 'label': '😢 Very Unhappy'},
    ];

    return DropdownButtonFormField<String>(
      decoration: InputDecoration(
        labelText: 'Overall Satisfaction *',
        border: OutlineInputBorder(),
      ),
      value: _overallSatisfaction,
      items: options.map((opt) => DropdownMenuItem(
        value: opt['value'],
        child: Text(opt['label']!),
      )).toList(),
      onChanged: (value) => setState(() => _overallSatisfaction = value),
      validator: (value) => value == null ? 'Please select satisfaction level' : null,
    );
  }

  Widget _buildStarRating(String label, int value, Function(int) onChanged) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('$label *', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w500)),
        SizedBox(height: 8),
        Row(
          children: List.generate(5, (index) {
            return IconButton(
              icon: Icon(
                index < value ? Icons.star : Icons.star_border,
                color: index < value ? Colors.amber : Colors.grey,
                size: 32,
              ),
              onPressed: () => onChanged(index + 1),
            );
          }),
        ),
        if (value > 0) Text('$value ${value == 1 ? 'star' : 'stars'}', style: TextStyle(color: Colors.grey[600])),
      ],
    );
  }

  Widget _buildRecommendField() {
    return DropdownButtonFormField<String>(
      decoration: InputDecoration(
        labelText: 'Would you recommend us? *',
        border: OutlineInputBorder(),
      ),
      value: _wouldRecommend,
      items: [
        DropdownMenuItem(value: 'yes', child: Text('Yes')),
        DropdownMenuItem(value: 'no', child: Text('No')),
        DropdownMenuItem(value: 'maybe', child: Text('Maybe')),
      ],
      onChanged: (value) => setState(() => _wouldRecommend = value),
      validator: (value) => value == null ? 'Please select an option' : null,
    );
  }
}

