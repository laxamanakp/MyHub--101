import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
import 'package:flutter_html/flutter_html.dart';
import 'package:url_launcher/url_launcher.dart';
import '../services/api_service.dart';

class LearnScreen extends StatefulWidget {
  const LearnScreen({Key? key}) : super(key: key);

  @override
  State<LearnScreen> createState() => _LearnScreenState();
}

class _LearnScreenState extends State<LearnScreen> with SingleTickerProviderStateMixin {
  TabController? _tabController;
  
  List<Map<String, dynamic>> _modules = [];
  List<Map<String, dynamic>> _faqs = [];
  bool _isLoading = true;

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
    await Future.wait([
      _loadModules(),
      _loadFAQs(),
    ]);
    setState(() => _isLoading = false);
  }

  Future<void> _loadModules() async {
    try {
      final token = await ApiService.getToken();
      if (token == null) {
        print('No token available');
        return;
      }

      final response = await http.get(
        Uri.parse('${ApiService.baseUrl}/learning-modules'),
        headers: {'Authorization': 'Bearer $token'},
      );

      print('Modules API Response Status: ${response.statusCode}');
      print('Modules API Response Body: ${response.body}');

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        print('Modules API Data: $data');
        if (data['success'] == true) {
          setState(() {
            _modules = List<Map<String, dynamic>>.from(data['modules'] ?? []);
          });
          print('Loaded ${_modules.length} modules');
        } else {
          print('API returned success: false - ${data['message']}');
        }
      } else {
        print('API returned status code: ${response.statusCode}');
        final errorData = jsonDecode(response.body);
        print('Error response: $errorData');
      }
    } catch (e, stackTrace) {
      print('Error loading modules: $e');
      print('Stack trace: $stackTrace');
    }
  }

  Future<void> _loadFAQs() async {
    try {
      final token = await ApiService.getToken();
      if (token == null) {
        print('No token available for FAQs');
        return;
      }

      final response = await http.get(
        Uri.parse('${ApiService.baseUrl}/faqs'),
        headers: {'Authorization': 'Bearer $token'},
      );

      print('FAQs API Response Status: ${response.statusCode}');
      print('FAQs API Response Body: ${response.body}');

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        print('FAQs API Data: $data');
        if (data['success'] == true) {
          setState(() {
            // Filter published FAQs - handle both boolean and int (1/0) formats
            _faqs = List<Map<String, dynamic>>.from(data['faqs'] ?? [])
                .where((faq) {
                  final isPublished = faq['is_published'];
                  return isPublished == true || isPublished == 1 || isPublished == '1';
                })
                .toList();
          });
          print('Loaded ${_faqs.length} FAQs');
        } else {
          print('FAQs API returned success: false - ${data['message']}');
        }
      } else {
        print('FAQs API returned status code: ${response.statusCode}');
        final errorData = jsonDecode(response.body);
        print('FAQs Error response: $errorData');
      }
    } catch (e, stackTrace) {
      print('Error loading FAQs: $e');
      print('Stack trace: $stackTrace');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: Text('Learn'),
        backgroundColor: Color(0xFFD84040),
        bottom: TabBar(
          controller: _tabController,
          tabs: [
            Tab(text: 'Learning Modules'),
            Tab(text: 'FAQs'),
          ],
        ),
      ),
      body: _isLoading
          ? Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabController,
              children: [
                _buildModulesTab(),
                _buildFAQsTab(),
              ],
            ),
    );
  }

  Widget _buildModulesTab() {
    if (_modules.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.menu_book, size: 64, color: Colors.grey[400]),
            SizedBox(height: 16),
            Text('No learning modules available', style: TextStyle(color: Colors.grey[600])),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: EdgeInsets.all(16),
      itemCount: _modules.length,
      itemBuilder: (context, index) {
        final module = _modules[index];
        return Card(
          margin: EdgeInsets.only(bottom: 12),
          child: ListTile(
            leading: CircleAvatar(
              backgroundColor: Color(0xFFD84040).withOpacity(0.1),
              child: Icon(Icons.school, color: Color(0xFFD84040)),
            ),
            title: Text(module['title'] ?? 'Untitled Module'),
            subtitle: Text(module['description'] ?? '', maxLines: 2, overflow: TextOverflow.ellipsis),
            trailing: Icon(Icons.chevron_right),
            onTap: () {
              _showModuleDetails(module);
            },
          ),
        );
      },
    );
  }

  Widget _buildFAQsTab() {
    if (_faqs.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.help_outline, size: 64, color: Colors.grey[400]),
            SizedBox(height: 16),
            Text('No FAQs available', style: TextStyle(color: Colors.grey[600])),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: EdgeInsets.all(16),
      itemCount: _faqs.length,
      itemBuilder: (context, index) {
        final faq = _faqs[index];
        return Card(
          margin: EdgeInsets.only(bottom: 12),
          child: ExpansionTile(
            leading: Icon(Icons.help_outline, color: Color(0xFFD84040)),
            title: Text(faq['question'] ?? 'Question'),
            children: [
              Padding(
                padding: EdgeInsets.all(16),
                child: Text(
                  faq['answer'] ?? 'No answer available',
                  style: TextStyle(color: Colors.grey[700]),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  void _showModuleDetails(Map<String, dynamic> module) {
    showDialog(
      context: context,
      builder: (context) => Dialog(
        insetPadding: EdgeInsets.all(16),
        child: Container(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.9),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Header
              Container(
                padding: EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Color(0xFFD84040),
                  borderRadius: BorderRadius.only(
                    topLeft: Radius.circular(12),
                    topRight: Radius.circular(12),
                  ),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        module['title'] ?? 'Module Details',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    IconButton(
                      icon: Icon(Icons.close, color: Colors.white),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
              ),
              // Content
              Expanded(
                child: SingleChildScrollView(
                  padding: EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (module['description'] != null) ...[
                        Text(
                          'Description',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: Colors.black87,
                          ),
                        ),
                        SizedBox(height: 8),
                        Text(
                          module['description'],
                          style: TextStyle(fontSize: 14, color: Colors.grey[700]),
                        ),
                        SizedBox(height: 20),
                      ],
                      if (module['content'] != null) ...[
                        Text(
                          'Content',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: Colors.black87,
                          ),
                        ),
                        SizedBox(height: 8),
                        Html(
                          data: module['content'],
                          style: {
                            "body": Style(
                              margin: Margins.zero,
                              padding: HtmlPaddings.zero,
                            ),
                            "p": Style(
                              margin: Margins.only(bottom: 12),
                              fontSize: FontSize(14),
                              lineHeight: LineHeight(1.6),
                              color: Colors.grey[800],
                            ),
                            "h1": Style(
                              fontSize: FontSize(20),
                              fontWeight: FontWeight.bold,
                              margin: Margins.only(bottom: 12, top: 16),
                            ),
                            "h2": Style(
                              fontSize: FontSize(18),
                              fontWeight: FontWeight.bold,
                              margin: Margins.only(bottom: 10, top: 14),
                            ),
                            "h3": Style(
                              fontSize: FontSize(16),
                              fontWeight: FontWeight.bold,
                              margin: Margins.only(bottom: 8, top: 12),
                            ),
                            "ul": Style(
                              margin: Margins.only(bottom: 12, left: 20),
                            ),
                            "ol": Style(
                              margin: Margins.only(bottom: 12, left: 20),
                            ),
                            "li": Style(
                              margin: Margins.only(bottom: 6),
                              fontSize: FontSize(14),
                            ),
                            "strong": Style(
                              fontWeight: FontWeight.bold,
                            ),
                            "em": Style(
                              fontStyle: FontStyle.italic,
                            ),
                          },
                        ),
                        SizedBox(height: 16),
                      ],
                      if (module['link_url'] != null) ...[
                        SizedBox(height: 16),
                        ElevatedButton.icon(
                          onPressed: () async {
                            final url = module['link_url'];
                            if (url != null && url.toString().isNotEmpty) {
                              try {
                                final uri = Uri.parse(url.toString());
                                if (await canLaunchUrl(uri)) {
                                  await launchUrl(uri, mode: LaunchMode.externalApplication);
                                } else {
                                  if (!mounted) return;
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(content: Text('Could not open URL')),
                                  );
                                }
                              } catch (e) {
                                if (!mounted) return;
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(content: Text('Error opening URL: $e')),
                                );
                              }
                            }
                          },
                          icon: Icon(Icons.open_in_new),
                          label: Text('Open External Resource'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Color(0xFFD84040),
                            foregroundColor: Colors.white,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

