package com.app.nianji.application

import com.app.nianji.domain.SCHEMA_VERSION
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.sql.DriverManager
import java.sql.SQLException

class SqliteJdbcSmokeTest {
    @Test
    fun sqliteEnforcesForeignKeysAndIsoDateCheckConstraint() {
        DriverManager.getConnection("jdbc:sqlite::memory:").use { conn ->
            conn.createStatement().use { st ->
                st.execute("PRAGMA foreign_keys = ON")
                st.execute("CREATE TABLE parent(id TEXT PRIMARY KEY)")
                st.execute(
                    "CREATE TABLE child(" +
                        "id TEXT PRIMARY KEY, " +
                        "parent_id TEXT NOT NULL REFERENCES parent(id), " +
                        "local_date TEXT NOT NULL CHECK (date(local_date, '+0 days') IS local_date)" +
                        ")",
                )
                st.execute("INSERT INTO parent(id) VALUES ('p1')")
                st.execute("INSERT INTO child(id, parent_id, local_date) VALUES ('c1', 'p1', '2026-12-15')")
                assertThrows(SQLException::class.java) {
                    st.execute("INSERT INTO child(id, parent_id, local_date) VALUES ('c2', 'missing', '2026-12-15')")
                }
                assertThrows(SQLException::class.java) {
                    st.execute("INSERT INTO child(id, parent_id, local_date) VALUES ('c3', 'p1', '2026-02-30')")
                }
            }
        }
        assertEquals(3, SCHEMA_VERSION)
    }
}
