import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/config/api_config.dart';
import 'package:hrms/models/payslip_model.dart';
import 'package:hrms/models/presence_model.dart';
import 'package:hrms/models/profile_model.dart';
import 'package:hrms/models/reportee_model.dart';

void main() {
  test('reportee reads nested teams_presence with out of office', () {
    final r = Reportee.fromJson({
      'id': 1, 'full_name': 'A B', 'status': 'busy', 'teams_status': 'Busy',
      'teams_presence': {'teams_label': 'In a meeting', 'teams_key': 'in_a_meeting', 'out_of_office': true, 'ooo_message': 'Back Monday'},
    });
    expect(r.statusLabel, 'In a meeting · Out of office');
    expect(r.presence.oooMessage, 'Back Monday');
    expect(r.statusBucket, 'dnd');
  });

  test('org node reads top-level fields; busy fallback', () {
    final n = OrganizationNode.fromJson({'id': 2, 'name': 'X', 'designation': 'D', 'status': 'busy', 'teams_label': 'Busy'});
    expect(n.statusLabel, 'Busy');
    expect(n.isDnd, true);
    final old = OrganizationNode.fromJson({'id': 3, 'name': 'Y', 'designation': 'D', 'status': 'busy'});
    expect(old.statusLabel, 'Busy');
  });

  test('out of office label is not repeated', () {
    final h = HierarchyEmployee.fromJson({'name': 'Z', 'level': '', 'designation': '', 'teams_label': 'Out of office', 'out_of_office': true});
    expect(h.statusLabel, 'Out of office');
  });

  test('presence summary label, OOO and off day', () {
    final p = PresenceSummary.fromJson({
      'locked': {}, 'punch': {}, 'timeline': [], 'statuses': [], 'sessions': [],
      'current': {'availability': 'DoNotDisturb', 'activity': 'Presenting', 'label': 'Presenting', 'out_of_office': true, 'ooo_message': 'Travel'},
      'day': {'type': 'holiday', 'label': 'Holiday', 'detail': 'Diwali'},
    });
    expect(p.displayLabel, 'Presenting');
    expect(p.outOfOffice, true);
    expect(p.isOffDay, true);
    final q = PresenceSummary.fromJson({'locked': {}, 'punch': {}, 'current': {'availability': 'Away'}});
    expect(q.displayLabel, 'Away');
    expect(q.isOffDay, false);
  });

  test('payslip month out of range does not crash', () {
    final s = Payslip.fromJson({'id': 1, 'payslip_id': 'P', 'month': 13, 'year': 2026});
    expect(s.monthName, 'Month 13');
    expect(Payslip.fromJson({'id': 1, 'payslip_id': 'P', 'month': 12, 'year': 2026}).formattedPeriod, 'December 2026');
  });

  test('file links are loaded from the app API base', () {
    const base = 'https://apihrms.innovyxtechlabs.com';
    expect(ApiConfig.rebaseFileUrl('http://apihrms.innovyxtechlabs.com/files/abc/p.png', base), '$base/files/abc/p.png');
    expect(ApiConfig.rebaseFileUrl('http://127.0.0.1:8000/files/abc/p.png', base), '$base/files/abc/p.png');
    expect(ApiConfig.rebaseFileUrl('/media/company_logos/x.png', base), '$base/media/company_logos/x.png');
    expect(ApiConfig.rebaseFileUrl('https://img.youtube.com/vi/x/0.jpg', base), 'https://img.youtube.com/vi/x/0.jpg');
    expect(ApiConfig.rebaseFileUrl('http://apihrms.innovyxtechlabs.com/files/t/a.pdf?x=1', '$base/'), '$base/files/t/a.pdf?x=1');
  });
}
