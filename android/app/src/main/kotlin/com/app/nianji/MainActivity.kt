package com.app.nianji

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.app.nianji.domain.SCHEMA_VERSION
import com.app.nianji.presentation.BrandCopy
import com.app.nianji.ui.theme.LocalNianjiColors
import com.app.nianji.ui.theme.NianjiKaiFontFamily
import com.app.nianji.ui.theme.NianjiTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            NianjiTheme {
                NianjiBootShell()
            }
        }
    }
}

@Composable
fun NianjiBootShell() {
    val colors = LocalNianjiColors.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.paper)
            .systemBarsPadding()
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Image(
            painter = painterResource(id = R.drawable.lotus_stage_4),
            contentDescription = BrandCopy.APP_NAME,
            modifier = Modifier.size(112.dp),
        )
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = BrandCopy.APP_NAME,
            color = colors.text,
            fontSize = 30.sp,
            fontFamily = NianjiKaiFontFamily,
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = BrandCopy.TAGLINE,
            color = colors.label,
            fontSize = 15.sp,
            fontFamily = NianjiKaiFontFamily,
        )
        Spacer(modifier = Modifier.height(24.dp))
        Surface(
            color = colors.surface,
            shape = RoundedCornerShape(12.dp),
        ) {
            Text(
                text = "原生离线骨架就绪 · Schema V$SCHEMA_VERSION",
                color = colors.muted,
                fontSize = 13.sp,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
            )
        }
    }
}

@Preview(showBackground = true, name = "宣纸浅色")
@Composable
private fun NianjiBootShellLightPreview() {
    NianjiTheme(darkTheme = false) {
        NianjiBootShell()
    }
}

@Preview(showBackground = true, name = "夜墨深色")
@Composable
private fun NianjiBootShellDarkPreview() {
    NianjiTheme(darkTheme = true) {
        NianjiBootShell()
    }
}
