import 'dart:async';

import 'package:flutter/material.dart';

import '../../constants/app_pages.dart';
import '../../models/chat_user_model.dart';
import '../../models/company_policy_model.dart';
import '../../providers/chat_scope.dart';
import '../../services/employee_service.dart';
import '../../theme/app_stitch_theme.dart';
import '../../utils/safe_state.dart';
import '../../utils/text.dart';
import '../../widgets/app_header.dart';
import '../../widgets/file_actions.dart';
import '../../widgets/office_map.dart' show plainError;
import '../../widgets/optimized_image.dart';
import '../../widgets/page_states.dart';
import '../../widgets/stitch_background.dart';

/// Looks like a search field and opens the search page.
class SearchBox extends StatelessWidget {
  const SearchBox({super.key});

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        child: Material(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          child: InkWell(
            borderRadius: BorderRadius.circular(18),
            onTap: () => Navigator.pushNamed(context, '/employee/search'),
            child: Container(
              constraints: const BoxConstraints(minHeight: 52),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), border: Border.all(color: AppStitchTheme.lightOutline)),
              child: Row(
                children: [
                  Icon(Icons.search_rounded, color: AppStitchTheme.primary),
                  const SizedBox(width: 12),
                  Expanded(child: Text('Search pages, people and policies', maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
                ],
              ),
            ),
          ),
        ),
      );
}

/// One search for pages, colleagues and company policies.
class SearchPage extends StatefulWidget {
  const SearchPage({super.key});

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> with SafeState {
  final _text = TextEditingController();
  Timer? _wait;
  bool _manager = false, _looking = false, _peopleFailed = false, _policiesFailed = false;
  List<CompanyPolicy> _policies = const [];
  List<ChatUser> _people = const [];
  int _asked = 0, _opening = 0;

  String get _q => _text.text.trim();

  @override
  void initState() {
    super.initState();
    EmployeeService.isReportingManager().then((v) => setState(() => _manager = v), onError: (_) {});
    _loadPolicies();
  }

  @override
  void dispose() {
    _wait?.cancel();
    _text.dispose();
    super.dispose();
  }

  Future<void> _loadPolicies() async {
    try {
      final r = await EmployeeService.getCompanyPolicies();
      setState(() {
        _policies = r.data ?? const [];
        _policiesFailed = !r.success;
      });
    } catch (_) {
      setState(() => _policiesFailed = true);
    }
  }

  void _typed(String _) {
    _wait?.cancel();
    final ask = ++_asked;
    setState(() {
      _looking = _q.length > 1;
      _peopleFailed = false;
      if (!_looking) _people = const [];
    });
    if (_looking) _wait = Timer(const Duration(milliseconds: 300), () => _find(ask));
  }

  Future<void> _find(int ask) async {
    List<ChatUser>? found;
    try {
      found = await ChatScope.of(context).searchUsers(_q);
    } catch (_) {}
    // Only the answer to the latest search counts.
    if (ask != _asked) return;
    setState(() {
      _looking = false;
      _peopleFailed = found == null;
      _people = found ?? const [];
    });
  }

  Future<void> _message(ChatUser u) async {
    if (_opening != 0) return;
    setState(() => _opening = u.id);
    try {
      final chat = await ChatScope.of(context).startDm(u.id);
      if (mounted) Navigator.pushNamed(context, '/employee/chat/thread', arguments: {'conversationId': chat.id});
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(plainError(e, 'Could not open the chat. Check your connection and try again.'))));
    }
    setState(() => _opening = 0);
  }

  Widget _head(String s) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 16, 4, 6),
        child: Semantics(header: true, child: Text(s, style: Theme.of(context).textTheme.titleSmall?.copyWith(color: AppStitchTheme.lightOnSurfaceVariant))),
      );

  Widget _box(List<Widget> rows) => Material(color: Colors.white, borderRadius: BorderRadius.circular(20), clipBehavior: Clip.antiAlias, child: Column(children: rows));

  Widget _row({required Widget lead, required String title, String? line, required VoidCallback? onTap, Widget? end}) => ListTile(
        minTileHeight: 58,
        leading: lead,
        title: Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.titleSmall),
        subtitle: line == null ? null : Text(line, maxLines: 1, overflow: TextOverflow.ellipsis),
        trailing: end ?? const Icon(Icons.chevron_right_rounded),
        onTap: onTap,
      );

  Widget _icon(IconData i) => Container(width: 40, height: 40, decoration: BoxDecoration(color: AppStitchTheme.brandTint, borderRadius: BorderRadius.circular(12)), child: Icon(i, size: 21, color: AppStitchTheme.primary));

  @override
  Widget build(BuildContext context) {
    final q = _q.toLowerCase();
    final pages = q.isEmpty ? AppPage.all.where((p) => _manager || !p.forManagers).toList() : AppPage.find(q, manager: _manager);
    final policies = q.isEmpty ? const <CompanyPolicy>[] : _policies.where((p) => q.split(RegExp(r'\s+')).every(p.name.toLowerCase().contains)).toList();
    final nothing = q.isNotEmpty && pages.isEmpty && policies.isEmpty && _people.isEmpty && !_looking && !_peopleFailed;
    return Scaffold(
      body: StitchBackground(
        child: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 680),
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 6),
                    child: AppHeader(
                      title: 'Search',
                      showBackButton: true,
                      titleWidget: TextField(
                        controller: _text,
                        autofocus: true,
                        textInputAction: TextInputAction.search,
                        onChanged: _typed,
                        decoration: InputDecoration(
                          hintText: 'Pages, people, policies',
                          prefixIcon: const Icon(Icons.search_rounded),
                          suffixIcon: _text.text.isEmpty
                              ? null
                              : IconButton(
                                  tooltip: 'Clear',
                                  icon: const Icon(Icons.close_rounded),
                                  onPressed: () {
                                    _text.clear();
                                    _typed('');
                                  },
                                ),
                        ),
                      ),
                    ),
                  ),
                  Expanded(
                    child: nothing
                        ? EmptyState(icon: Icons.search_off_rounded, title: 'Nothing found', message: 'Try a shorter word, or a first name.')
                        : ListView(
                            padding: const EdgeInsets.fromLTRB(16, 0, 16, 28),
                            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                            children: [
                              if (pages.isNotEmpty) ...[
                                _head(q.isEmpty ? 'All pages' : 'Pages'),
                                _box([for (final p in pages) _row(lead: _icon(p.icon), title: p.name, onTap: () => p.open(context))]),
                              ],
                              if (_looking || _people.isNotEmpty || _peopleFailed) ...[
                                _head('People'),
                                _box([
                                  if (_peopleFailed)
                                    _row(
                                      lead: _icon(Icons.cloud_off_rounded),
                                      title: 'Could not search people',
                                      line: 'Tap to try again',
                                      onTap: () => _typed(''),
                                    )
                                  else if (_people.isEmpty)
                                    const Padding(padding: EdgeInsets.all(18), child: Center(child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2.6))))
                                  else
                                    for (final u in _people)
                                      _row(
                                        lead: OptimizedAvatar(initials: initialsOf(u.displayName), backgroundColor: AppStitchTheme.brandTint, foregroundColor: AppStitchTheme.primary),
                                        title: u.displayName,
                                        line: u.email,
                                        onTap: _opening == 0 ? () => _message(u) : null,
                                        end: _opening == u.id
                                            ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                                            : Icon(Icons.chat_rounded, color: AppStitchTheme.primary, semanticLabel: 'Send a message'),
                                      ),
                                ]),
                              ],
                              if (policies.isNotEmpty) ...[
                                _head('Policies'),
                                _box([
                                  for (final p in policies)
                                    _row(
                                      lead: _icon(Icons.policy_rounded),
                                      title: p.name,
                                      line: (p.documentUrl ?? '').isEmpty ? 'No file yet' : null,
                                      onTap: (p.documentUrl ?? '').isEmpty ? null : () => openFile(context, p.documentUrl!, p.name),
                                    ),
                                ]),
                              ],
                              if (q.isNotEmpty && _policiesFailed) Padding(padding: const EdgeInsets.all(12), child: TextButton(onPressed: _loadPolicies, child: const Text('Policies could not load. Try again'))),
                            ],
                          ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
