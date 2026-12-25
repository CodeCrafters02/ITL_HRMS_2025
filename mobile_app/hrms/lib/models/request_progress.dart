import '../utils/text.dart';

/// When Payroll decided a request and paid it.
class RequestProgress {
  const RequestProgress({this.decided, this.paid = false, this.paidOn});
  final String? decided, paidOn;
  final bool paid;

  factory RequestProgress.fromJson(Object? json) {
    final j = json is Map ? json : const {};
    String? day(Object? v) => v == null ? null : sayDate(v);
    return RequestProgress(decided: day(j['decided_on']), paid: j['paid'] == true, paidOn: day(j['paid_on']));
  }
}
