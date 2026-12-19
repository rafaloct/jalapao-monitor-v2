package br.gov.to.jalapao.jalapao_monitor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.SystemClock
import android.util.Log

/**
 * Mock GPS SOMENTE do flavor staging (source set `staging`): este arquivo
 * não entra nos APKs production/e2e.
 *
 * Uso (broadcast EXPLÍCITO — broadcast implícito não acorda receiver de
 * manifesto desde o Android 8):
 *
 *   adb shell appops set br.gov.to.jalapao.jalapao_monitor.staging \
 *       android:mock_location allow
 *   adb shell am broadcast \
 *       -n br.gov.to.jalapao.jalapao_monitor.staging/.MockLocationReceiver \
 *       -a br.gov.to.jalapao.jalapao_monitor.SIMULAR_GPS_CAMPO \
 *       --ed lat -10.5469 --ed lon -46.4211 --ef acc 3.5
 *   # limpar: --ez clear true
 *
 * Pré-condição do Android: o pacote precisa estar autorizado como app de
 * localização fictícia (Opções do desenvolvedor > Selecionar app de local
 * fictício) ou com `appops set ... android:mock_location allow`.
 *
 * Segurança: receiver exportado apenas no staging, para dados sintéticos de
 * teste de campo. Nunca usar com conta/dados reais; produção não contém
 * esta classe nem o receiver no manifesto.
 */
class MockLocationReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        // Defesa em profundidade: mesmo se o receiver for copiado para outro
        // flavor por engano, só o pacote .staging aceita coordenadas.
        if (!context.packageName.endsWith(".staging")) {
            Log.w(TAG, "ignorado fora do staging: ${context.packageName}")
            return
        }

        val locationManager =
            context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val providers = providers()

        if (intent.getBooleanExtra(EXTRA_CLEAR, false)) {
            for (provider in providers) {
                runCatching { locationManager.removeTestProvider(provider) }
                    .onFailure { Log.w(TAG, "removeTestProvider($provider): $it") }
            }
            Log.i(TAG, "mock GPS removido")
            return
        }

        val lat = intent.getDoubleExtra(EXTRA_LAT, Double.NaN)
        val lon = intent.getDoubleExtra(EXTRA_LON, Double.NaN)
        val acc = intent.getFloatExtra(EXTRA_ACC, 5.0f)
        if (lat.isNaN() || lon.isNaN() ||
            lat !in -90.0..90.0 || lon !in -180.0..180.0 ||
            acc.isNaN() || acc <= 0.0f || acc > 1000.0f
        ) {
            Log.w(TAG, "coordenada inválida lat=$lat lon=$lon acc=$acc")
            return
        }

        for (provider in providers) {
            runCatching {
                try {
                    locationManager.addTestProvider(
                        provider,
                        false, // requiresNetwork
                        false, // requiresSatellite
                        false, // requiresCell
                        false, // hasMonetaryCost
                        true, // supportsAltitude
                        true, // supportsSpeed
                        true, // supportsBearing
                        1, // powerRequirement: baixo
                        1, // accuracy: fina
                    )
                } catch (alreadyExists: IllegalArgumentException) {
                    // Provider de teste já registrado: reaproveitar.
                }
                locationManager.setTestProviderEnabled(provider, true)
                val location = Location(provider).apply {
                    latitude = lat
                    longitude = lon
                    accuracy = acc
                    altitude = intent.getDoubleExtra(EXTRA_ALT, 0.0)
                    speed = intent.getFloatExtra(EXTRA_SPEED, 0.0f)
                    bearing = intent.getFloatExtra(EXTRA_BEARING, 0.0f)
                    time = System.currentTimeMillis()
                    elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
                }
                locationManager.setTestProviderLocation(provider, location)
            }.onFailure { Log.w(TAG, "mock GPS $provider falhou: $it") }
        }
        Log.i(TAG, "mock GPS lat=$lat lon=$lon acc=$acc providers=$providers")
    }

    private fun providers(): List<String> {
        // geolocator pode ler do fused (Play services) ou do gps puro,
        // conforme o aparelho; alimentar todos os providers de teste.
        val providers = mutableListOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            providers += LocationManager.FUSED_PROVIDER
        }
        return providers
    }

    companion object {
        private const val TAG = "MockLocationReceiver"
        const val EXTRA_LAT = "lat"
        const val EXTRA_LON = "lon"
        const val EXTRA_ACC = "acc"
        const val EXTRA_ALT = "alt"
        const val EXTRA_SPEED = "speed"
        const val EXTRA_BEARING = "bearing"
        const val EXTRA_CLEAR = "clear"
    }
}
