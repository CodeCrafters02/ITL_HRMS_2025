import 'package:flutter_test/flutter_test.dart';
import 'package:hrms/config/api_config.dart';

void main() {
  test('reads every shape of refusal the server sends', () {
    expect(ApiConfig.errorOf({'detail': 'No'}), 'No');
    expect(ApiConfig.errorOf({'detail': ['No']}), 'No');
    expect(ApiConfig.errorOf(['No']), 'No');
    expect(ApiConfig.errorOf({'leave_type': ['Choose a leave type.']}), 'Choose a leave type.');
    expect(ApiConfig.errorOf({'message': 'No'}), 'No');
    expect(ApiConfig.errorOf({}), null);
    expect(ApiConfig.errorOf(null), null);
  });
}
