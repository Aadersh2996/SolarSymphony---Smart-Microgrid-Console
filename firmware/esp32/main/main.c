/*
 * SolarSymphony — Optional ESP32 HIL Control Firmware Template (ESP-IDF C)
 *
 * STATUS: TEMPLATE ONLY — NOT COMPILED OR PHYSICALLY VALIDATED (NO ESP32 ATTACHED).
 *
 * Binding sign convention (matches src/microgrid/plant/simulator.py):
 *   N = load_w - pv_w
 *   B > 0 => battery discharging into the system
 *   B < 0 => battery charging from the system
 *   G = N - B  (> 0 grid import, < 0 grid export)
 *
 * Protocol: newline-delimited JSON over USB UART (115200 baud, 8N1).
 *   Input line:  {"v":1,"run_id":"hil_01","step":42,"pv_w":100,"load_w":300,"battery_wh":250,"previous_grid_w":150,"ramp_limit_w":100}
 *   Output line: {"v":1,"run_id":"hil_01","step":42,"battery_w":50.00,"reason":"ramp_limit","status":"ok"}
 *
 * SAFETY: Low-voltage, fused, isolated demonstrator ONLY. No utility mains connection.
 *         Does NOT actuate relays or physical loads automatically.
 */

#include <math.h>
#include <stdio.h>
#include <string.h>
#include "cJSON.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const float CAP_WH = 500.0f;
static const float MIN_SOC = 0.15f;
static const float MAX_SOC = 0.85f;
static const float MAX_CH_W = 400.0f;
static const float MAX_DIS_W = 400.0f;
static const float ETA_CH = 0.95f;
static const float ETA_DIS = 0.95f;
static const float DT_H = 1.0f / 60.0f;

static float clampf(float x, float lo, float hi) {
    if (x < lo) return lo;
    if (x > hi) return hi;
    return x;
}

static void handle_line(const char *line) {
    cJSON *root = cJSON_Parse(line);
    if (!root) {
        printf("{\"v\":1,\"step\":0,\"battery_w\":0,\"reason\":\"malformed_json\",\"status\":\"error\"}\n");
        fflush(stdout);
        return;
    }

    cJSON *jv = cJSON_GetObjectItem(root, "v");
    cJSON *jrun = cJSON_GetObjectItem(root, "run_id");
    cJSON *jstep = cJSON_GetObjectItem(root, "step");
    cJSON *jpv = cJSON_GetObjectItem(root, "pv_w");
    cJSON *jload = cJSON_GetObjectItem(root, "load_w");
    cJSON *jbat = cJSON_GetObjectItem(root, "battery_wh");
    cJSON *jgprev = cJSON_GetObjectItem(root, "previous_grid_w");
    cJSON *jramp = cJSON_GetObjectItem(root, "ramp_limit_w");

    if (!cJSON_IsNumber(jv) || jv->valueint != 1 || !cJSON_IsNumber(jstep) ||
        !cJSON_IsNumber(jpv) || !cJSON_IsNumber(jload) || !cJSON_IsNumber(jbat) ||
        !cJSON_IsNumber(jgprev)) {
        printf("{\"v\":1,\"step\":0,\"battery_w\":0,\"reason\":\"schema_error\",\"status\":\"error\"}\n");
        fflush(stdout);
        cJSON_Delete(root);
        return;
    }

    const char *run_id = cJSON_IsString(jrun) ? jrun->valuestring : "unknown";
    int step = jstep->valueint;
    float pv_w = (float)jpv->valuedouble;
    float load_w = (float)jload->valuedouble;
    float bat_wh = (float)jbat->valuedouble;
    float g_prev = (float)jgprev->valuedouble;
    float ramp_w = cJSON_IsNumber(jramp) ? (float)jramp->valuedouble : 100.0f;

    if (!isfinite(pv_w) || !isfinite(load_w) || !isfinite(bat_wh) || !isfinite(g_prev) ||
        pv_w < 0.0f || load_w < 0.0f || bat_wh < 0.0f) {
        printf("{\"v\":1,\"run_id\":\"%s\",\"step\":%d,\"battery_w\":0,\"reason\":\"invalid_value\",\"status\":\"error\"}\n",
               run_id, step);
        fflush(stdout);
        cJSON_Delete(root);
        return;
    }

    float e_min = CAP_WH * MIN_SOC;
    float e_max = CAP_WH * MAX_SOC;
    float max_dis = fminf(MAX_DIS_W, fmaxf(0.0f, bat_wh - e_min) * ETA_DIS / DT_H);
    float max_ch = fminf(MAX_CH_W, fmaxf(0.0f, e_max - bat_wh) / (ETA_CH * DT_H));
    float net_w = load_w - pv_w;

    float b_ramp_lo = net_w - (g_prev + ramp_w);
    float b_ramp_hi = net_w - (g_prev - ramp_w);
    float i_lo = fmaxf(-max_ch, b_ramp_lo);
    float i_hi = fminf(max_dis, b_ramp_hi);

    float b_cmd = 0.0f;
    const char *reason = "hold_zero";
    if (i_lo > i_hi) {
        if (max_dis < b_ramp_lo) {
            b_cmd = max_dis;
            reason = "saturated_discharge_unavoidable_ramp";
        } else {
            b_cmd = -max_ch;
            reason = "saturated_charge_unavoidable_ramp";
        }
    } else {
        b_cmd = clampf(0.0f, i_lo, i_hi);
        reason = (fabsf(b_cmd) < 1e-4f) ? "hold_zero" : "ramp_limit";
    }

    printf("{\"v\":1,\"run_id\":\"%s\",\"step\":%d,\"battery_w\":%.3f,\"reason\":\"%s\",\"status\":\"ok\"}\n",
           run_id, step, b_cmd, reason);
    fflush(stdout);
    cJSON_Delete(root);
}

void app_main(void) {
    char buf[512];
    while (1) {
        if (fgets(buf, sizeof(buf), stdin) != NULL) {
            handle_line(buf);
        } else {
            vTaskDelay(pdMS_TO_TICKS(10));
        }
    }
}
