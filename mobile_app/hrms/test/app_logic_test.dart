import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/config/api_config.dart';
import 'package:hrms/models/chat_message_model.dart';
import 'package:hrms/models/chat_user_model.dart';
import 'package:hrms/pages/employee/loan_application_page.dart' show loanEmi;
import 'package:hrms/pages/employee/widgets/today_card.dart' show sayHours, sayTime, secondsSince;
import 'package:hrms/providers/chat_provider.dart';
import 'package:hrms/utils/tasks.dart';
import 'package:hrms/utils/text.dart';
import 'package:hrms/widgets/office_map.dart' show plainError;

ChatMessage msg(int id, String who, String text) => ChatMessage(
      id: id,
      conversationId: 1,
      sender: ChatUser(id: 0, username: who, email: ''),
      content: text,
      attachmentUrl: null,
      attachmentName: null,
      attachmentMime: null,
      createdAt: DateTime(2026),
    );

void main() {
  test('a sent text leaves the waiting list only when the server has its own copy', () {
    final a = OutgoingText(msg(-1, 'me', 'ok'), 5), b = OutgoingText(msg(-2, 'me', 'ok'), 5);
    expect(stillWaiting([a, b], [msg(4, 'me', 'ok'), msg(6, 'you', 'ok')], 1, 'me'), [a, b]);
    expect(stillWaiting([a, b], [msg(6, 'me', 'ok')], 1, 'me'), [b]);
    expect(stillWaiting([a, b], [msg(6, 'me', 'ok'), msg(7, 'me', 'ok')], 1, 'me'), isEmpty);
    expect(stillWaiting([a], [msg(6, 'me', 'ok')], 2, 'me'), [a]);
  });

  test('tasks go under the right heading', () {
    final now = DateTime(2026, 12, 24, 23, 50);
    String g(String d, {bool done = false}) => taskGroup(d, done: done, now: now);
    expect([g('2026-12-23'), g('2026-12-24'), g('2026-12-25'), g('2026-12-31'), g('2027-01-01'), g('')], ['Overdue', 'Today', 'Tomorrow', 'Next 7 days', 'Later', 'No due date']);
    expect(g('2026-12-01', done: true), 'Done');
  });

  test('worked time runs past midnight and never goes below zero', () {
    expect(secondsSince('22:00:00', DateTime(2026, 12, 25, 1)), 3 * 3600);
    expect(secondsSince('09:00', DateTime(2026, 12, 25, 10, 30)), 5400);
    expect(secondsSince(null, DateTime(2026)), 0);
    expect([sayHours(-5), sayHours(59 * 60), sayHours(8 * 3600 + 300)], ['0m', '59m', '8h 05m']);
    expect([sayTime('00:05'), sayTime('12:00:00'), sayTime('18:30')], ['12:05 am', '12:00 pm', '6:30 pm']);
  });

  test('text reads well', () {
    expect([sentence('work_from_home'), sentence('PENDING'), sentence(null)], ['Work from home', 'Pending', '']);
    expect(sayRange('2026-11-04', '2026-11-06'), '4 to 6 Nov 2026');
    expect(sayRange('2026-12-30', '2027-01-02'), '30 Dec 2026 to 2 Jan 2027');
    expect(sayRange('2026-11-04', '2026-11-04'), '4 Nov 2026');
    expect(plainError('SocketException: Failed host lookup', 'Try again.'), 'Try again.');
    expect(plainError('Exception: You have 2 days left.', 'x'), 'You have 2 days left.');
  });

  test('monthly loan payment', () {
    expect(loanEmi(12000, 10, 12), closeTo(1100, 0.01));
    expect(loanEmi(12000, 10, 0), 0);
  });

  test('lists ask for everything, not the first ten', () {
    expect(ApiConfig.whole('/x/'), '/x/?page_size=100');
    expect(ApiConfig.whole('/x/?a=1'), '/x/?a=1&page_size=100');
  });

  test('automatic messages read like sentences', () {
    expect(tidyMessage('\u{1F680} New Task: Archive old files'), 'New Task: Archive old files');
    expect(tidyMessage('A LOW priority task. Deadline: 2026-12-15.'), 'A low priority task. Deadline: 15 Dec 2026.');
    expect(tidyMessage('Low stock \u2600\uFE0F at HIGH Street, room 12'), 'Low stock at HIGH Street, room 12');
    expect(tidyMessage(null), '');
  });
}
