package br.gov.to.jalapao.jalapao_monitor;

import androidx.test.rule.ActivityTestRule;
import dev.flutter.plugins.integration_test.FlutterTestRunner;
import org.junit.Rule;
import org.junit.runner.RunWith;

// J-6: Java (não Kotlin) de propósito — o parser estático do AWS Device Farm
// não extrai testes de dex gerado por Kotlin moderno (PARSING_FAILED/SKIPPED).
@RunWith(FlutterTestRunner.class)
public class MainActivityTest {
  @Rule
  public ActivityTestRule<MainActivity> rule =
      new ActivityTestRule<>(MainActivity.class, true, false);

  // J-6: @Test estático de propósito — o dex-test-parser do AWS Device Farm
  // (modo standard) exige >=1 método JUnit4 descobrível no test APK; os testes
  // Dart reais são reportados dinamicamente pelo FlutterTestRunner.
  @org.junit.Test
  public void placeholder() {}
}
